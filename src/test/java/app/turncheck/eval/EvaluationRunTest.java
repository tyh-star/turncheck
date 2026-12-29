package app.turncheck.eval;

import app.turncheck.ai.ScriptedModel;
import app.turncheck.ai.SuggestionService;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.PrintStream;
import java.nio.charset.Charset;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

/** Invented cases and a scripted model. */
class EvaluationRunTest {

    private static final String HEADER = "id,room,item,age_at_move_in,move_in_rating,move_in_note,move_out_rating,move_out_note\n";
    private static final String SHELF = "s1,Hallway,Coat shelf,7 years,4,Solid,2,\"Brackets bent, shelf leans\"\n";
    private static final String RUG = "r1,Study,Rug,,3,Faded,3,\"Faded, burn mark\"\n";
    private static final String DAMAGE = """
            {"quotes":["Brackets bent"],"reason":"The brackets are bent.","label":"damage"}""";
    private static final String MAINTENANCE = """
            {"quotes":["shelf leans"],"reason":"The shelf leans.","label":"maintenance"}""";
    private static final String INVENTED = """
            {"quotes":["kicked"],"reason":"The brackets are bent.","label":"damage"}""";
    private static final String NEW = """
            {"quotes":["burn mark"],"finding":"new_issue","reason":"The burn mark is new.","label":"damage"}""";
    private static final String OLD = """
            {"quotes":["Faded"],"finding":"repeats_existing","reason":"The fading is old.","label":"none"}""";

    @TempDir
    Path folder;
    private final ScriptedModel model = new ScriptedModel();
    private final ByteArrayOutputStream printed = new ByteArrayOutputStream();

    @Test
    void writesOneRecordPerCaseInTheAgreedShape() throws IOException {
        model.answer(INVENTED).answer(DAMAGE).answer(DAMAGE).answer(NEW).answer(NEW);
        JsonNode records = run(HEADER + SHELF + RUG);
        assertEquals(2, records.size());
        JsonNode shelf = records.get(0);
        assertEquals(List.of("id", "task", "prediction", "status", "reason", "evidence", "rejected_attempts"),
                List.copyOf(shelf.propertyNames()));
        assertEquals("s1", shelf.get("id").asString());
        assertEquals("label", shelf.get("task").asString());
        assertEquals("damage", shelf.get("prediction").asString());
        assertEquals("ok", shelf.get("status").asString());
        assertEquals("Brackets bent", shelf.get("evidence").get(0).asString());
        JsonNode rejected = shelf.get("rejected_attempts").get(0);
        assertEquals(INVENTED, rejected.get("raw_output").asString());
        assertTrue(rejected.get("check").asString().startsWith("quote: "));
        assertEquals("new_problem", records.get(1).get("task").asString());
        assertEquals("new problem", records.get(1).get("prediction").asString());
        assertTrue(records.get(1).get("rejected_attempts").isEmpty());

        JsonNode about = read(EvaluationRun.ABOUT);
        assertEquals("scripted", about.get("model").asString());
        assertEquals("abc123", about.get("commit").asString());
        assertTrue(about.get("prompt_version").asString().matches("[0-9a-f]{12}"));
        assertFalse(about.get("date").asString().isEmpty());
        assertFalse(Files.exists(folder.resolve(EvaluationRun.UNFINISHED)));
    }

    @Test
    void putsBothReadingsInTheReasonWhenTheyDiffer() throws IOException {
        model.answer(DAMAGE).answer(MAINTENANCE).answer(OLD).answer(OLD);
        JsonNode records = run(HEADER + SHELF + RUG);
        JsonNode split = records.get(0);
        assertEquals("no_suggestion", split.get("status").asString());
        assertTrue(split.get("prediction").isNull());
        String reason = split.get("reason").asString();
        assertTrue(reason.contains("Reading 1: damage. The brackets are bent."), reason);
        assertTrue(reason.contains("Reading 2: maintenance. The shelf leans."), reason);
        assertEquals("no change", records.get(1).get("prediction").asString());
    }

    @Test
    void aServiceFailureStopsTheRunAndIsNeverAnAnswer() throws IOException {
        model.answer(DAMAGE).answer(DAMAGE).answer(NEW).fail("The API could not be reached.");
        EvaluationException stop = assertThrows(EvaluationException.class, () -> run(HEADER + SHELF + RUG));
        assertTrue(stop.getMessage().contains("case r1. The second reading failed."), stop.getMessage());
        assertFalse(Files.exists(folder.resolve(EvaluationRun.PREDICTIONS)));
        int asked = model.questions.size();

        model.answer(NEW).answer(NEW);
        JsonNode records = run(HEADER + SHELF + RUG);
        assertEquals(2, records.size());
        assertEquals(asked + 2, model.questions.size(), "the answered case is not asked again");
    }

    @Test
    void savesAndPrintsEachCaseAsSoonAsItIsAnswered() throws IOException {
        List<Integer> savedWhenAsked = new ArrayList<>();
        ScriptedModel watched = new ScriptedModel() {
            @Override
            public synchronized Reply ask(String system, String user, Map<String, Object> schema) throws ModelCallException {
                savedWhenAsked.add(Files.exists(folder.resolve(EvaluationRun.UNFINISHED))
                        ? read(EvaluationRun.UNFINISHED).get("answered").size() : 0);
                return super.ask(system, user, schema);
            }
        };
        watched.answer(DAMAGE).answer(DAMAGE).answer(NEW).answer(NEW);
        run(HEADER + SHELF + RUG, watched);
        assertEquals(List.of(0, 0, 1, 1), savedWhenAsked, "the first case is on disk before the second is asked");
        assertTrue(printed.toString().contains("Case s1: ok (1 of 2)"), printed.toString());
        assertTrue(printed.toString().contains("Case r1: ok (2 of 2)"), printed.toString());
    }

    @Test
    void neverReplacesOrMixesResults() throws IOException {
        model.answer(DAMAGE).fail("down");
        assertThrows(EvaluationException.class, () -> run(HEADER + SHELF));
        assertThrows(EvaluationException.class, () -> run(HEADER + RUG), "an unfinished run with other cases stays untouched");
        model.answer(DAMAGE).answer(DAMAGE);
        run(HEADER + SHELF);
        assertThrows(EvaluationException.class, () -> run(HEADER + SHELF), "finished predictions are not replaced");
    }

    @Test
    void neverSendsAnythingOutsideTheNamedColumns() throws IOException {
        model.answer(DAMAGE).answer(DAMAGE);
        run(HEADER.strip() + ",expected_label\n" + SHELF.strip() + ",SECRET-ANSWER\n");
        assertTrue(model.questions.stream().noneMatch(q -> q.contains("SECRET-ANSWER") || q.contains("s1")));
        assertTrue(printed.toString().contains("not used or sent: expected_label"));
    }

    @Test
    void refusesUnclearFilesBeforeAskingAnything() {
        assertProblem("no column named: item, ", HEADER.replace(",item,", ",thing,").replace("age_at_move_in", "age") + SHELF);
        assertProblem("appears twice", HEADER + SHELF + SHELF);
        assertProblem("whole numbers from 1 to 5", HEADER + SHELF.replace(",4,", ",,"));
        assertProblem("whole numbers from 1 to 5", HEADER + SHELF.replace(",4,", ",4.5,"));
        assertProblem("went up", HEADER + SHELF.replace(",4,", ",1,"));
        assertProblem("Put quotes around", HEADER + SHELF.replace("\"", ""));
        assertProblem("no cases", HEADER);
        assertTrue(model.questions.isEmpty());
    }

    @Test
    void readsExcelFilesButNotTheWrongEncoding() throws IOException {
        model.answer(DAMAGE).answer(DAMAGE);
        assertEquals("s1", run("\uFEFF" + (HEADER + SHELF).replace("\n", "\r\n")).get(0).get("id").asString());
        Path file = Files.write(folder.resolve("old.csv"), (HEADER + SHELF.replace("Solid", "Sol\u00eddo"))
                .getBytes(Charset.forName("windows-1252")));
        assertTrue(assertThrows(EvaluationException.class, () -> CaseFile.read(file)).getMessage().contains("UTF-8"));
    }

    @Test
    void doesNotAskAboutAnUnchangedItemWithoutANote() throws IOException {
        JsonNode record = run(HEADER + "x1,Study,Door,,4,,4,\n").get(0);
        assertEquals("no_suggestion", record.get("status").asString());
        assertTrue(record.get("prediction").isNull());
        assertTrue(model.questions.isEmpty());
    }

    private void assertProblem(String expected, String csv) {
        String message = assertThrows(EvaluationException.class, () -> run(csv)).getMessage();
        assertTrue(message.contains(expected), message);
    }

    private JsonNode run(String csv) throws IOException {
        return run(csv, model);
    }

    private JsonNode run(String csv, ScriptedModel model) throws IOException {
        Path file = Files.writeString(folder.resolve("cases.csv"), csv);
        new EvaluationRun(new SuggestionService(model), "medium", "abc123", 1, new PrintStream(printed)).run(file, folder);
        return read(EvaluationRun.PREDICTIONS);
    }

    private JsonNode read(String name) {
        return JsonMapper.builder().build().readTree(folder.resolve(name).toFile());
    }
}
