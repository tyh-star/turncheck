package app.turncheck.web;

import app.turncheck.ai.LabelModel;
import app.turncheck.ai.ScriptedModel;
import app.turncheck.inspection.TestFiles;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Primary;
import org.springframework.http.MediaType;
import org.springframework.mock.web.MockMultipartFile;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.List;
import java.util.Map;
import java.util.stream.StreamSupport;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.multipart;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;

/** The whole flow through the normal API, with invented data and a scripted model. */
@SpringBootTest
@AutoConfigureMockMvc
class InspectionApiTest {

    @TempDir
    static Path data;

    @DynamicPropertySource
    static void properties(DynamicPropertyRegistry registry) {
        registry.add("turncheck.data-dir", () -> data.toString().replace('\\', '/'));
        registry.add("turncheck.evals-dir", () -> data.resolve("evals").toString().replace('\\', '/'));
        registry.add("spring.datasource.url", () -> "jdbc:h2:mem:flow;DB_CLOSE_DELAY=-1");
    }

    @TestConfiguration
    static class Config {
        @Bean
        @Primary
        ScriptedModel scriptedModel() {
            return new ScriptedModel();
        }
    }

    private static final String DAMAGE = """
            {"quotes":["Brackets bent"],"reason":"The brackets are bent.","label":"damage"}""";
    private static final String OLD = """
            {"quotes":["Flickers"],"finding":"repeats_existing","reason":"This was already noted.","label":"none"}""";
    private static final JsonMapper JSON = JsonMapper.builder().build();

    @Autowired
    MockMvc mvc;
    @Autowired
    LabelModel model;

    private ScriptedModel script() {
        return (ScriptedModel) model;
    }

    @BeforeEach
    void loadRecord() throws Exception {
        script().available = true;
        send(200, multipart("/api/inspection/move-in").file(new MockMultipartFile("file", "record.xlsx", null,
                TestFiles.workbook(
                        new Object[]{1, "Hallway", "Coat shelf", "7 years", 4, "Solid"},
                        new Object[]{2, "Hallway", "Lamp", "3 years", 3, "Flickers"},
                        new Object[]{3, "Study", "Desk", "", 2, "Wobbly"},
                        new Object[]{4, "Study", "Wall", "", null, "Not checked"},
                        new Object[]{5, "Study", "Vent", "", 4, ""}))).param("replace", "true"));
    }

    @Test
    void runsTheWholeFlow() throws Exception {
        assertEquals(List.of("Hallway", "Study"), StreamSupport.stream(view().get("rooms").spliterator(), false)
                .map(r -> r.get("name").asString()).toList());

        entry(1, 2, "Brackets bent", false);
        entry(2, 3, "Flickers", false);
        entry(3, 5, "", false);
        entry(4, 3, "Two dents", false);
        JsonNode view = entry(5, null, "Behind boxes", true);

        assertEquals("WORSE", item(view, 1).get("outcome").asString());
        assertEquals("SAME", item(view, 2).get("outcome").asString());
        assertEquals("BETTER", item(view, 3).get("outcome").asString());
        assertFalse(item(view, 3).get("needsDecision").asBoolean(), "a better rating needs no label");
        assertEquals("CANNOT_COMPARE", item(view, 4).get("outcome").asString());
        assertFalse(item(view, 4).get("needsDecision").asBoolean());
        assertEquals("CANNOT_COMPARE", item(view, 5).get("outcome").asString());

        // An invented quote is rejected, logged and retried; then the second reading agrees.
        script().answer(DAMAGE.replace("Brackets bent", "smashed")).answer(DAMAGE).answer(DAMAGE);
        send(202, post("/api/items/" + id(1) + "/suggestion"));
        view = waitForSuggestions();
        assertEquals("DAMAGE", item(view, 1).get("suggestion").get("label").asString());
        JsonNode readings = item(view, 1).get("suggestion").get("readings");
        assertEquals(2, readings.size());
        assertEquals(1, readings.get(0).get("rejectedAnswers").asInt());
        assertEquals("Brackets bent", readings.get(1).get("quotes").get(0).asString());

        // The second item repeats an old condition.
        script().answer(OLD).answer(OLD);
        send(202, post("/api/suggestions"));
        view = waitForSuggestions();
        assertEquals("REPEATS_EXISTING", item(view, 2).get("suggestion").get("status").asString());

        JsonNode log = send(200, get("/api/suggestions/log"));
        assertTrue(StreamSupport.stream(log.spliterator(), false).anyMatch(a ->
                a.get("outcome").asString().equals("REJECTED") && a.get("reading").asInt() == 1 && a.get("rawOutput").asString().contains("smashed")));

        // Nothing is final until a person has decided every item.
        JsonNode blocked = send(409, post("/api/report/finalize"));
        assertEquals(2, blocked.get("details").size());
        decide(200, 1, "MAINTENANCE", "Brackets were loose");
        assertEquals("MAINTENANCE", item(view(), 1).get("decision").get("finalLabel").asString());
        assertEquals("DAMAGE", item(view(), 1).get("decision").get("aiLabel").asString(), "the AI label is kept beside it");
        send(409, post("/api/report/finalize"));
        decide(200, 2, "NO_NEW_ISSUE", "");
        assertFalse(send(200, post("/api/report/finalize")).get("finalizedAt").isNull());

        // A final report is locked until it is reopened.
        send(409, put("/api/items/" + id(1) + "/move-out").contentType(MediaType.APPLICATION_JSON)
                .content("{\"rating\":1,\"note\":\"\",\"couldNotCheck\":false}"));
        send(200, post("/api/report/reopen"));
        view = entry(1, 1, "Brackets bent, shelf fell", false);
        assertTrue(item(view, 1).get("decision").isNull(), "a changed entry needs a new decision");
        assertTrue(item(view, 1).get("suggestion").isNull());
        assertTrue(item(view, 1).get("unsafe").asBoolean());
    }

    @Test
    void keepsASplitAndAFailureApart() throws Exception {
        entry(1, 2, "Brackets bent", false);
        script().answer(DAMAGE).answer(DAMAGE.replace("\"damage\"", "\"maintenance\""));
        send(202, post("/api/suggestions"));
        JsonNode split = item(waitForSuggestions(), 1).get("suggestion");
        assertEquals("READINGS_DIFFER", split.get("status").asString());
        assertTrue(split.get("label").isNull());
        assertEquals("DAMAGE", split.get("readings").get(0).get("label").asString());
        assertEquals("MAINTENANCE", split.get("readings").get(1).get("label").asString());
        assertEquals(0, view().get("ai").get("waiting").asInt(), "a split is a result");
        decide(200, 1, "DAMAGE", "");
        assertTrue(item(view(), 1).get("decision").get("aiLabel").isNull(), "a split suggests no label");
        assertEquals("READINGS_DIFFER", item(view(), 1).get("decision").get("aiStatus").asString());

        script().answer(DAMAGE).fail("The API could not be reached.");
        send(202, post("/api/items/" + id(1) + "/suggestion"));
        JsonNode view = waitForSuggestions();
        assertEquals("READING_FAILED", item(view, 1).get("suggestion").get("status").asString());
        assertEquals(1, view.get("ai").get("waiting").asInt(), "a failed reading can be asked again with the rest");
    }

    @Test
    void addsAnItemToARoomAndComparesIt() throws Exception {
        JsonNode view = send(201, post("/api/items").contentType(MediaType.APPLICATION_JSON)
                .content("{\"room\":\"hallway\",\"name\":\"Mirror\",\"age\":\"1 year\",\"rating\":5,\"note\":\"New\"}"));
        assertEquals("Hallway", item(view, 6).get("room").asString(), "it joins the existing room");
        assertEquals("WORSE", item(entry(6, 3, "Corner chipped", false), 6).get("outcome").asString());

        send(400, post("/api/items").contentType(MediaType.APPLICATION_JSON).content("{\"room\":\"Hallway\",\"name\":\" \"}"));
        send(400, post("/api/items").contentType(MediaType.APPLICATION_JSON)
                .content("{\"room\":\"Hallway\",\"name\":\"Hook\",\"rating\":9}"));
    }

    @Test
    void savesAndRemovesPhotos() throws Exception {
        JsonNode view = send(201, multipart("/api/items/" + id(1) + "/photos")
                .file(new MockMultipartFile("file", "p.jpg", "image/jpeg", TestFiles.withExif(TestFiles.jpeg(60, 40), 1)))
                .param("date", "MOVE_IN"));
        String photo = item(view, 1).get("inPhotos").get(0).get("id").asString();
        byte[] served = mvc.perform(get("/api/photos/" + photo)).andReturn().getResponse().getContentAsByteArray();
        assertFalse(new String(served, StandardCharsets.ISO_8859_1).contains("Exif"));
        send(200, delete("/api/photos/" + photo));
        assertFalse(Files.exists(data.resolve("photos").resolve(photo + ".jpg")));
        send(404, get("/api/photos/" + photo));
        send(400, multipart("/api/items/" + id(1) + "/photos")
                .file(new MockMultipartFile("file", "p.jpg", "image/jpeg", new byte[]{1, 2})).param("date", "MOVE_IN"));
    }

    @Test
    void refusesWrongInputAndProtectsLoadedWork() throws Exception {
        entryExpecting(400, 1, 6, "", false);
        entryExpecting(400, 1, 3, "", true);
        send(409, multipart("/api/inspection/move-in").file(new MockMultipartFile("file", "x.xlsx", null,
                TestFiles.workbook(new Object[]{1, "Hallway", "Lamp", "", 3, ""}))));
        entry(1, 3, "Loose", false);
        decide(400, 1, "NO_NEW_ISSUE", "");
        entry(3, 5, "", false);
        decide(409, 3, "DAMAGE", "");
    }

    @Test
    void worksWithoutAnApiKeyAndSaysSo() throws Exception {
        script().available = false;
        entry(1, 3, "Loose", false);
        assertFalse(view().get("ai").get("available").asBoolean());
        assertTrue(send(409, post("/api/suggestions")).get("message").asString().contains("no API key"));
        decide(200, 1, "MAINTENANCE", "");
        assertTrue(item(view(), 1).get("decision").get("aiLabel").isNull());
    }

    @Test
    void passesOnTheEvaluationFileAsItIsNow() throws Exception {
        assertTrue(send(200, get("/api/evaluation")).get("results").isNull(), "no file, no evaluation");
        Path file = Files.createDirectories(data.resolve("evals")).resolve("results.json");
        Files.writeString(file, "{\"model\":\"first\"}");
        assertEquals("first", send(200, get("/api/evaluation")).get("results").get("model").asString());
        Files.writeString(file, "{\"model\":\"second\"}");
        assertEquals("second", send(200, get("/api/evaluation")).get("results").get("model").asString());
        for (String unreadable : List.of("{", "", "null", "[]")) {
            Files.writeString(file, unreadable);
            send(409, get("/api/evaluation"));
        }
        Files.delete(file);
    }

    @Test
    void creditsOnlyTheDemoPhotos() throws Exception {
        byte[] demo = Files.readAllBytes(Path.of("demo", "photos", "21-in.jpg"));
        JsonNode view = send(201, multipart("/api/items/" + id(1) + "/photos")
                .file(new MockMultipartFile("file", "any-name.jpg", null, demo)).param("date", "MOVE_IN"));
        assertTrue(item(view, 1).get("inPhotos").get(0).get("standIn").asBoolean());
        view = send(201, multipart("/api/items/" + id(1) + "/photos")
                .file(new MockMultipartFile("file", "21-in.jpg", null, TestFiles.jpeg(40, 30))).param("date", "MOVE_OUT"));
        assertFalse(item(view, 1).get("outPhotos").get(0).get("standIn").asBoolean(), "the content counts, not the name");
        assertTrue(mvc.perform(get("/api/photo-sources")).andReturn().getResponse().getContentAsString()
                .contains("Aaron Gustafson"));
    }

    /** Uses the official workbook when it is present on this computer. It is never part of the repository. */
    @Test
    void theOfficialDataGivesTheExpectedCounts() throws Exception {
        Path file = Path.of("input", "Project 2 sample data.xlsx");
        org.junit.jupiter.api.Assumptions.assumeTrue(Files.exists(file), "official workbook not on this computer");
        byte[] bytes = Files.readAllBytes(file);
        send(200, multipart("/api/inspection/move-in").file(new MockMultipartFile("file", "record.xlsx", null, bytes))
                .param("replace", "true"));
        try (var book = org.apache.poi.ss.usermodel.WorkbookFactory.create(file.toFile(), null, true)) {
            var format = new org.apache.poi.ss.usermodel.DataFormatter();
            for (var row : book.getSheet("Move-out")) {
                if (row.getRowNum() == 0) {
                    continue;
                }
                String rating = format.formatCellValue(row.getCell(3));
                entry(Integer.parseInt(format.formatCellValue(row.getCell(0))),
                        rating.isEmpty() ? null : Integer.valueOf(rating), format.formatCellValue(row.getCell(4)),
                        rating.isEmpty());
            }
        }
        JsonNode view = view();
        JsonNode counts = view.get("counts");
        assertEquals(List.of(26, 18, 5, 1, 2), List.of(counts.get("items").asInt(), counts.get("worse").asInt(),
                counts.get("same").asInt(), counts.get("better").asInt(), counts.get("cannotCompare").asInt()));
        assertEquals("CANNOT_COMPARE", item(view, 22).get("outcome").asString());
        assertEquals("CANNOT_COMPARE", item(view, 26).get("outcome").asString());
        assertEquals("2024-09-01", view.get("moveInDate").asString());
        assertEquals("2026-12-15", view.get("moveOutDate").asString());
    }

    // ---- helpers ----

    private JsonNode send(int status, MockHttpServletRequestBuilder request) throws Exception {
        var response = mvc.perform(request).andReturn().getResponse();
        String body = response.getContentAsString(StandardCharsets.UTF_8);
        assertEquals(status, response.getStatus(), body);
        return JSON.readTree(body);
    }

    private JsonNode send(int status, org.springframework.test.web.servlet.request.MockMultipartHttpServletRequestBuilder request)
            throws Exception {
        var response = mvc.perform(request).andReturn().getResponse();
        String body = response.getContentAsString(StandardCharsets.UTF_8);
        assertEquals(status, response.getStatus(), body);
        return JSON.readTree(body);
    }

    private JsonNode view() throws Exception {
        return send(200, get("/api/inspection"));
    }

    private static JsonNode item(JsonNode view, int number) {
        for (JsonNode room : view.get("rooms")) {
            for (JsonNode item : room.get("items")) {
                if (item.get("number").asInt() == number) {
                    return item;
                }
            }
        }
        throw new AssertionError("no item " + number);
    }

    private long id(int number) throws Exception {
        return item(view(), number).get("id").asLong();
    }

    private JsonNode entry(int number, Integer rating, String note, boolean couldNotCheck) throws Exception {
        return entryExpecting(200, number, rating, note, couldNotCheck);
    }

    private JsonNode entryExpecting(int status, int number, Integer rating, String note, boolean couldNotCheck) throws Exception {
        Map<String, Object> body = new java.util.HashMap<>(Map.of("note", note, "couldNotCheck", couldNotCheck));
        body.put("rating", rating);
        return send(status, put("/api/items/" + id(number) + "/move-out").contentType(MediaType.APPLICATION_JSON)
                .content(JSON.writeValueAsString(body)));
    }

    private void decide(int status, int number, String label, String note) throws Exception {
        send(status, put("/api/items/" + id(number) + "/decision").contentType(MediaType.APPLICATION_JSON)
                .content(JSON.writeValueAsString(Map.of("label", label, "note", note))));
    }

    private JsonNode waitForSuggestions() throws Exception {
        for (int i = 0; i < 100; i++) {
            JsonNode view = view();
            if (!view.get("ai").get("running").asBoolean()) {
                return view;
            }
            Thread.sleep(50);
        }
        throw new AssertionError("suggestions did not finish");
    }
}
