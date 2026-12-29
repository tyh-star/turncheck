package app.turncheck.ai;

import app.turncheck.ai.Reading.AttemptOutcome;
import app.turncheck.ai.SuggestionResult.Status;
import org.junit.jupiter.api.Test;

import java.util.List;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotEquals;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

class SuggestionServiceTest {

    private static final ItemFacts SHELF = new ItemFacts("Hallway", "Coat shelf", "7 years", 4, "",
            2, "Brackets bent, shelf leans");
    private static final ItemFacts LAMP = new ItemFacts("Hallway", "Lamp", "", 3, "Flickers", 3, "Still flickers, cord cut");
    private static final String DAMAGE = """
            {"quotes":["Brackets bent"],"reason":"Bent brackets go beyond everyday use.","label":"damage"}""";
    private static final String DAMAGE_TOO = """
            {"quotes":["shelf leans"],"reason":"The shelf leans because its brackets were bent.","label":"damage"}""";
    private static final String MAINTENANCE = """
            {"quotes":["shelf leans"],"reason":"A leaning shelf needs a repair.","label":"maintenance"}""";
    private static final String INVENTED = """
            {"quotes":["pulled down by force"],"reason":"Bent brackets go beyond everyday use.","label":"damage"}""";
    private static final String OLD = """
            {"quotes":["Still flickers"],"finding":"repeats_existing","reason":"The flicker was already noted.","label":"none"}""";
    private static final String NEW_DAMAGE = """
            {"quotes":["cord cut"],"finding":"new_issue","reason":"The cut cord is new.","label":"damage"}""";
    private static final String NEW_MAINTENANCE = """
            {"quotes":["cord cut"],"finding":"new_issue","reason":"The cut cord is new.","label":"maintenance"}""";

    private final ScriptedModel model = new ScriptedModel();
    private final SuggestionService service = new SuggestionService(model);

    // ---- two readings ----

    @Test
    void suggestsALabelOnlyWhenBothReadingsAgree() {
        model.answer(DAMAGE).answer(DAMAGE_TOO);
        SuggestionResult result = service.suggest(SHELF);
        assertEquals(Status.SUGGESTED, result.status());
        assertEquals(Label.DAMAGE, result.label());
        assertEquals(List.of("Brackets bent"), result.readings().get(0).quotes());
        assertEquals(List.of("shelf leans"), result.readings().get(1).quotes(), "both readings are kept");
    }

    @Test
    void suggestsNothingWhenTheReadingsDiffer() {
        model.answer(DAMAGE).answer(MAINTENANCE);
        SuggestionResult result = service.suggest(SHELF);
        assertEquals(Status.READINGS_DIFFER, result.status());
        assertNull(result.label());
        assertEquals(List.of(Label.DAMAGE, Label.MAINTENANCE), result.readings().stream().map(Reading::label).toList());
    }

    @Test
    void suggestsNothingWhenOnlyOneReadingPassesTheChecks() {
        model.answer(DAMAGE).answer(INVENTED).answer(INVENTED);
        SuggestionResult result = service.suggest(SHELF);
        assertEquals(Status.READINGS_DIFFER, result.status());
        assertNull(result.label());
        assertTrue(result.readings().get(0).valid());
        assertEquals(Reading.Status.REJECTED, result.readings().get(1).status());
        assertNull(result.readings().get(1).label(), "a rejected reading never carries a label");
    }

    @Test
    void theSecondReadingIsSeparate() {
        model.answer(INVENTED).answer(DAMAGE).answer(MAINTENANCE);
        service.suggest(SHELF);
        String second = model.questions.get(2);
        for (String trace : List.of("pulled down by force", "Bent brackets go beyond", "rejected", "damage")) {
            assertFalse(second.contains(trace), "the second question must not show: " + trace);
        }
        assertTrue(second.contains("Brackets bent, shelf leans"));
        assertNotEquals(model.systems.get(0), model.systems.get(2));
    }

    @Test
    void theSecondReadingListsTheOptionsInTheOppositeOrder() {
        for (Job job : Job.values()) {
            String first = Prompts.system(job, 1);
            String second = Prompts.system(job, 2);
            assertTrue(first.indexOf("- normal_wear") < first.indexOf("- damage") && first.indexOf("- damage") < first.indexOf("- maintenance"));
            assertTrue(second.indexOf("- maintenance") < second.indexOf("- damage") && second.indexOf("- damage") < second.indexOf("- normal_wear"));
            assertNotEquals(Prompts.schema(job, 1).toString(), Prompts.schema(job, 2).toString());
        }
        assertTrue(Prompts.VERSION.matches("[0-9a-f]{12}"));
    }

    @Test
    void comparesNotesWithBothReadings() {
        model.answer(OLD).answer(OLD);
        SuggestionResult same = service.suggest(LAMP);
        assertEquals(Job.COMPARE_NOTES, same.job());
        assertEquals(Status.REPEATS_EXISTING, same.status());
        assertNull(same.label());

        model.answer(NEW_DAMAGE).answer(NEW_DAMAGE);
        assertEquals(Label.DAMAGE, service.suggest(LAMP).label());

        model.answer(OLD).answer(NEW_DAMAGE);
        assertEquals(Status.READINGS_DIFFER, service.suggest(LAMP).status());

        model.answer(NEW_MAINTENANCE).answer(NEW_DAMAGE);
        assertEquals(Status.READINGS_DIFFER, service.suggest(LAMP).status(), "both see something new, but not the same thing");
    }

    // ---- a failed service is not an opinion ----

    @Test
    void neverPresentsAFailedReadingAsADisagreement() {
        model.answer(DAMAGE).fail("The API could not be reached.");
        SuggestionResult result = service.suggest(SHELF);
        assertEquals(Status.READING_FAILED, result.status());
        assertNull(result.label());
        assertEquals("The second reading failed. The API could not be reached.", result.message());
        assertEquals(Reading.Status.FAILED, result.readings().get(1).status());
        assertEquals(AttemptOutcome.CALL_FAILED, result.readings().get(1).attempts().getFirst().outcome());
    }

    @Test
    void saysWhenTheFirstReadingFailed() {
        model.fail("The API could not be reached.");
        SuggestionResult result = service.suggest(SHELF);
        assertEquals(Status.READING_FAILED, result.status());
        assertTrue(result.message().startsWith("The first reading failed."));
        assertEquals(1, model.questions.size(), "no second request once there can be no result");
    }

    @Test
    void aFailureDuringTheRetryIsAlsoAFailure() {
        model.answer(INVENTED).fail("The API could not be reached.");
        assertEquals(Status.READING_FAILED, service.suggest(SHELF).status());
    }

    // ---- the checks and the one retry ----

    @Test
    void retriesOnceAfterAnInventedQuoteAndKeepsTheRejectedAnswer() {
        model.answer(INVENTED).answer(DAMAGE).answer(DAMAGE_TOO);
        SuggestionResult result = service.suggest(SHELF);
        assertEquals(Status.SUGGESTED, result.status());
        List<Reading.Attempt> attempts = result.readings().getFirst().attempts();
        assertEquals(2, attempts.size());
        assertEquals(AttemptOutcome.REJECTED, attempts.getFirst().outcome());
        assertEquals(INVENTED, attempts.getFirst().rawOutput());
        assertEquals("quote", attempts.getFirst().failures().getFirst().check());
        assertTrue(model.questions.get(1).contains("pulled down by force"), "the retry says what was wrong");
    }

    @Test
    void givesNoLabelWhenNeitherReadingPasses() {
        model.answer(INVENTED).answer(INVENTED).answer(INVENTED).answer(INVENTED);
        SuggestionResult result = service.suggest(SHELF);
        assertEquals(Status.NO_SUGGESTION, result.status());
        assertNull(result.label());
        assertEquals(4, model.questions.size(), "never more than one retry per reading");
    }

    @Test
    void treatsBrokenOrUnfinishedOutputAsAFailedAnswer() {
        model.answer("not json").stop("{\"quotes\":[", "max_tokens").answer(DAMAGE);
        Reading first = service.suggest(SHELF).readings().getFirst();
        assertEquals(Reading.Status.REJECTED, first.status());
        assertEquals(List.of("output", "output"),
                first.attempts().stream().map(a -> a.failures().getFirst().check()).toList());
    }

    @Test
    void doesNotAskWhenThereIsNoMoveOutNoteToQuote() {
        SuggestionResult result = service.suggest(new ItemFacts("Hallway", "Coat shelf", "7 years", 4, "", 2, " "));
        assertEquals(Status.NO_SUGGESTION, result.status());
        assertTrue(result.readings().isEmpty());
        assertTrue(model.questions.isEmpty());
    }

    @Test
    void onlyWorseItemsAndUnchangedItemsWithANoteGoToTheAi() {
        assertTrue(facts(4, 3, "note").job().isPresent());
        assertTrue(facts(3, 3, "note").job().isPresent());
        assertFalse(facts(3, 3, "").job().isPresent());
        assertFalse(facts(2, 5, "note").job().isPresent());
        assertFalse(facts(null, 3, "note").job().isPresent());
        assertFalse(facts(3, null, "note").job().isPresent());
        assertThrows(IllegalArgumentException.class, () -> service.suggest(facts(2, 5, "note")));
    }

    private static ItemFacts facts(Integer in, Integer out, String note) {
        return new ItemFacts("Hallway", "Lamp", "", in, "", out, note);
    }
}
