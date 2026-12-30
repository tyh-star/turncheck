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

        JsonNode log = send(200, get("/api/ai-log"));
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
    void passesOnThePhotoResultsAsTheyAreNow() throws Exception {
        assertTrue(send(200, get("/api/evaluation/photos")).get("results").isNull());
        assertTrue(send(200, get("/api/evaluation/photo-pairs")).get("results").isNull());
        Path file = Files.createDirectories(data.resolve("evals/photos")).resolve("photo-results.json");
        Files.writeString(file, "{\"photos\":3}");
        assertEquals(3, send(200, get("/api/evaluation/photos")).get("results").get("photos").asInt());
        Files.writeString(file, "{");
        assertTrue(send(409, get("/api/evaluation/photos")).get("message").asString().contains("evals/photos/photo-results.json"));
        Files.delete(file);
        Path pairs = Files.createDirectories(data.resolve("evals/photo-pairs"));
        Files.writeString(pairs.resolve("truth.json"), "{\"different_places\":[4]}");
        JsonNode answer = send(200, get("/api/evaluation/photo-pairs"));
        assertTrue(answer.get("results").isNull());
        assertEquals(4, answer.get("truth").get("different_places").get(0).asInt());
        assertTrue(answer.get("samePlace").isNull());
        Files.writeString(pairs.resolve("same-place.json"), "{\"same_place\":[8]}");
        assertEquals(8, send(200, get("/api/evaluation/photo-pairs")).get("samePlace").get("same_place").get(0).asInt());
        Files.delete(pairs.resolve("same-place.json"));
        Files.delete(pairs.resolve("truth.json"));
    }

    @Test
    void creditsOnlyTheDemoPhotos() throws Exception {
        byte[] demo = Files.readAllBytes(Path.of("demo", "photos", "07-in.jpg"));
        JsonNode view = send(201, multipart("/api/items/" + id(1) + "/photos")
                .file(new MockMultipartFile("file", "any-name.jpg", null, demo)).param("date", "MOVE_IN"));
        JsonNode credit = item(view, 1).get("inPhotos").get(0).get("standIn");
        assertEquals("HomeSpot HQ", credit.get("photographer").asString());
        assertEquals("CC BY 2.0", credit.get("licence").asString());
        assertEquals("http://www.homespothq.com/", credit.get("photographerLink").asString());
        assertTrue(credit.get("source").asString().startsWith("https://www.flickr.com/"));
        view = send(201, multipart("/api/items/" + id(1) + "/photos")
                .file(new MockMultipartFile("file", "07-in.jpg", null, TestFiles.jpeg(40, 30))).param("date", "MOVE_OUT"));
        assertTrue(item(view, 1).get("outPhotos").get(0).get("standIn").isNull(), "the content counts, not the name");
    }

    // ---- photo check ----

    private static String look(String view, String... findings) {
        return "{\"view\":\"" + view + "\",\"findings\":[" + String.join(",", findings) + "]}";
    }

    private static String mark(String photo, int x, String seen) {
        return "{\"photo\":\"" + photo + "\",\"seen\":\"" + seen + "\",\"box\":{\"x1\":" + x + ",\"y1\":0,\"x2\":" + (x + 10)
                + ",\"y2\":10},\"check\":\"Feel the edge\",\"note_quote\":null}";
    }

    private JsonNode addPhoto(int number, String date) throws Exception {
        return send(201, multipart("/api/items/" + id(number) + "/photos")
                .file(new MockMultipartFile("file", "p.jpg", null, TestFiles.jpeg(100, 50))).param("date", date));
    }

    private JsonNode checkPhotos(int number) throws Exception {
        send(202, post("/api/items/" + id(number) + "/photo-check"));
        for (int i = 0; i < 100; i++) {
            if (!view().get("photoChecks").get("running").asBoolean()) {
                return view();
            }
            Thread.sleep(50);
        }
        throw new AssertionError("the photo check did not finish");
    }

    @Test
    void anAddedFindingWorksLikeAnyOtherNote() throws Exception {
        entry(5, 4, "", false);
        send(409, post("/api/items/" + id(5) + "/photo-check"));
        addPhoto(5, "MOVE_IN");
        JsonNode view = addPhoto(5, "MOVE_OUT");
        assertEquals("SAME", item(view, 5).get("outcome").asString());
        assertFalse(item(view, 5).get("needsDecision").asBoolean());
        assertTrue(item(view, 5).get("photoCheck").isNull(), "nothing is checked before somebody asks");
        assertEquals(1, view.get("photoChecks").get("waiting").asInt());

        script().photoAnswer(1, look("different_spot", mark("move_out_1", 0, "Chip in the paint"), mark("move_out_1", 50, "Dark smudge")))
                .photoAnswer(2, look("different_spot", mark("departure_1", 2, "Paint chip")));
        view = checkPhotos(5);
        JsonNode check = item(view, 5).get("photoCheck");
        assertEquals("DIFFERENT_SPOT", check.get("view").asString());
        assertEquals(2, check.get("findings").size());
        assertEquals(2, check.get("findings").get(0).get("readings").asInt());
        assertEquals(1, check.get("findings").get(1).get("readings").asInt());
        assertEquals(item(view, 5).get("outPhotos").get(0).get("id").asString(), check.get("findings").get(0).get("photoId").asString());
        assertEquals(2, view.get("photoChecks").get("openFindings").asInt());
        assertEquals(0, view.get("photoChecks").get("waiting").asInt());

        long chip = check.get("findings").get(0).get("id").asLong();
        long smudge = check.get("findings").get(1).get("id").asLong();
        view = send(200, post("/api/items/" + id(5) + "/findings/" + smudge + "/close"));
        assertEquals("CLOSED", item(view, 5).get("photoCheck").get("findings").get(1).get("state").asString());
        assertEquals(1, view.get("photoChecks").get("openFindings").asInt());
        send(404, post("/api/items/" + id(5) + "/findings/" + smudge + "/close"));
        send(404, post("/api/items/" + id(1) + "/findings/" + chip + "/close"));

        view = send(200, put("/api/items/" + id(5) + "/move-out").contentType(MediaType.APPLICATION_JSON)
                .content("{\"rating\":4,\"note\":\"Chip in the paint by the frame\",\"couldNotCheck\":false,\"addedFindings\":[" + chip + "]}"));
        assertTrue(item(view, 5).get("needsDecision").asBoolean());
        assertEquals("COMPARE_NOTES", item(view, 5).get("job").asString());
        assertTrue(item(view, 5).get("outNoteFromPhotoCheck").asBoolean());
        assertEquals("ADDED", item(view, 5).get("photoCheck").get("findings").get(0).get("state").asString());
        assertEquals(0, view.get("photoChecks").get("openFindings").asInt());
        view = entry(5, 4, "", false);
        assertFalse(item(view, 5).get("outNoteFromPhotoCheck").asBoolean());
        assertTrue(item(view, 5).get("photoCheck").isNull(), "the findings were made for a note that is gone");
    }

    @Test
    void addingOneFindingKeepsTheOthers() throws Exception {
        entry(1, 2, "Bracket bent", false);
        addPhoto(1, "MOVE_OUT");
        String quoting = mark("move_out_1", 0, "Bent bracket").replace("\"note_quote\":null", "\"note_quote\":\"Bracket bent\"");
        script().photoAnswer(1, look("no_move_in_photo", quoting, mark("move_out_1", 50, "Dark smudge")))
                .photoAnswer(2, look("no_move_in_photo"));
        JsonNode findings = item(checkPhotos(1), 1).get("photoCheck").get("findings");
        int smudge = findings.get(0).get("seen").asString().equals("Dark smudge") ? 0 : 1;
        decide(200, 1, "DAMAGE", "");

        JsonNode view = send(200, put("/api/items/" + id(1) + "/move-out").contentType(MediaType.APPLICATION_JSON)
                .content("{\"rating\":2,\"note\":\"Bracket bent. Dark smudge\",\"couldNotCheck\":false,\"addedFindings\":["
                        + findings.get(smudge).get("id").asLong() + "]}"));
        findings = item(view, 1).get("photoCheck").get("findings");
        assertEquals("ADDED", findings.get(smudge).get("state").asString());
        assertEquals("OPEN", findings.get(1 - smudge).get("state").asString());
        assertEquals("Bracket bent", findings.get(1 - smudge).get("noteQuote").asString());
        assertEquals(1, view.get("photoChecks").get("openFindings").asInt());
        assertTrue(item(view, 1).get("decision").isNull(), "the label was chosen for the old note");

        assertFalse(item(entry(1, 2, "Seen today: Bracket bent. Dark smudge, left", false), 1).get("photoCheck").isNull(), "only words added");
        assertTrue(item(entry(1, 2, "Seen today: Brackets bent. Dark smudge, left", false), 1).get("photoCheck").isNull(), "a word changed");
    }

    @Test
    void aChangedNoteOrPhotoClearsTheFindings() throws Exception {
        entry(1, 2, "Bent", false);
        addPhoto(1, "MOVE_OUT");
        List<org.junit.jupiter.api.function.Executable> changes = List.of(
                () -> entry(1, 2, "Loose", false),
                () -> addPhoto(1, "MOVE_IN"),
                () -> send(200, delete("/api/photos/" + item(view(), 1).get("inPhotos").get(0).get("id").asString())));
        for (int i = 0; i < changes.size(); i++) {
            boolean moveIn = i == 2;
            String look = moveIn ? "different_spot" : "no_move_in_photo";
            script().photoAnswer(1, look(look, mark("move_out_1", 0, "Dent"))).photoAnswer(2, look(look));
            assertEquals(1, checkPhotos(1).get("photoChecks").get("openFindings").asInt());
            if (i == 0) {
                assertFalse(item(entry(1, 3, "Bent", false), 1).get("photoCheck").isNull(), "a rating is not part of the check");
            }
            try {
                changes.get(i).execute();
            } catch (Throwable e) {
                throw new AssertionError(e);
            }
            assertTrue(item(view(), 1).get("photoCheck").isNull());
            assertFalse(item(view(), 1).get("outNoteFromPhotoCheck").asBoolean());
        }
    }

    @Test
    void openFindingsNeverBlockTheReportAndFailuresAreShown() throws Exception {
        for (int number = 1; number <= 5; number++) {
            entry(number, number == 5 ? null : 5, "", number == 5);
        }
        addPhoto(3, "MOVE_OUT");
        script().photoFail(1, "The AI did not answer in time.").photoFail(2, "The AI did not answer in time.");
        JsonNode view = checkPhotos(3);
        assertEquals("FAILED", item(view, 3).get("photoCheck").get("status").asString());
        assertEquals("The AI did not answer in time.", item(view, 3).get("photoCheck").get("message").asString());
        assertEquals(1, view.get("photoChecks").get("waiting").asInt(), "it can be tried again");

        String bad = look("no_move_in_photo", mark("move_out_1", 95, "Dent"));
        script().photoAnswer(1, bad).photoAnswer(1, look("no_move_in_photo", mark("move_out_1", 90, "Dent")))
                .photoFail(2, "The AI did not answer in time.");
        view = checkPhotos(3);
        assertEquals("ONE_READING", item(view, 3).get("photoCheck").get("status").asString());
        JsonNode log = send(200, get("/api/ai-log"));
        assertTrue(StreamSupport.stream(log.spliterator(), false).anyMatch(a -> a.get("task").asString().equals("PHOTO_CHECK")
                && a.get("outcome").asString().equals("REJECTED") && a.get("rawOutput").asString().equals(bad)));

        assertEquals(1, view.get("photoChecks").get("openFindings").asInt());
        for (JsonNode room : view.get("rooms")) {
            for (JsonNode i : room.get("items")) {
                if (i.get("needsDecision").asBoolean()) {
                    decide(200, i.get("number").asInt(), "DAMAGE", "");
                }
            }
        }
        assertFalse(send(200, post("/api/report/finalize")).get("finalizedAt").isNull());
        send(409, post("/api/items/" + id(3) + "/photo-check"));
    }

    @Test
    void thePhotoCheckNeedsAKeyAndSaysSo() throws Exception {
        entry(1, 3, "Loose", false);
        addPhoto(1, "MOVE_OUT");
        script().available = false;
        assertTrue(send(409, post("/api/photo-checks")).get("message").asString().contains("no API key"));
        assertTrue(send(409, post("/api/items/" + id(1) + "/photo-check")).get("message").asString().contains("no API key"));
        assertTrue(item(view(), 1).get("photoCheck").isNull());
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
