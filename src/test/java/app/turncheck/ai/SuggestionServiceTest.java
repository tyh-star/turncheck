package app.turncheck.ai;

import app.turncheck.ai.SuggestionResult.AttemptOutcome;
import app.turncheck.ai.SuggestionResult.Status;
import org.junit.jupiter.api.Test;

import java.util.List;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

class SuggestionServiceTest {

    private static final ItemFacts SHELF = new ItemFacts("Hallway", "Coat shelf", "7 years", 4, "",
            2, "Brackets bent, shelf leans");
    private static final String GOOD = """
            {"quotes":["Brackets bent"],"reason":"Bent brackets go beyond everyday use.","label":"damage"}""";
    private static final String INVENTED = """
            {"quotes":["pulled down by force"],"reason":"Bent brackets go beyond everyday use.","label":"damage"}""";

    private final ScriptedModel model = new ScriptedModel();
    private final SuggestionService service = new SuggestionService(model);

    @Test
    void returnsACheckedSuggestion() {
        model.answer(GOOD);
        SuggestionResult result = service.suggest(SHELF);
        assertEquals(Status.SUGGESTED, result.status());
        assertEquals(Label.DAMAGE, result.label());
        assertEquals(List.of("Brackets bent"), result.quotes());
        assertEquals(1, result.attempts().size());
    }

    @Test
    void retriesOnceAfterAnInventedQuoteAndKeepsTheRejectedAnswer() {
        model.answer(INVENTED).answer(GOOD);
        SuggestionResult result = service.suggest(SHELF);
        assertEquals(Status.SUGGESTED, result.status());
        assertEquals(2, result.attempts().size());
        assertEquals(AttemptOutcome.REJECTED, result.attempts().getFirst().outcome());
        assertEquals(INVENTED, result.attempts().getFirst().rawOutput());
        assertEquals("quote", result.attempts().getFirst().failures().getFirst().check());
        assertTrue(model.questions.get(1).contains("pulled down by force"), "the retry says what was wrong");
    }

    @Test
    void givesNoLabelAfterTwoFailures() {
        model.answer(INVENTED).answer(INVENTED);
        SuggestionResult result = service.suggest(SHELF);
        assertEquals(Status.NO_SUGGESTION, result.status());
        assertNull(result.label());
        assertNull(result.reason());
        assertEquals(2, result.attempts().size());
        assertEquals(2, model.questions.size(), "never more than one retry");
    }

    @Test
    void treatsBrokenOrUnfinishedOutputAsAFailedAnswer() {
        model.answer("not json").stop("{\"quotes\":[", "max_tokens");
        SuggestionResult result = service.suggest(SHELF);
        assertEquals(Status.NO_SUGGESTION, result.status());
        assertEquals(List.of("output", "output"),
                result.attempts().stream().map(a -> a.failures().getFirst().check()).toList());
    }

    @Test
    void reportsAFailedCallWithoutInventingALabel() {
        model.fail("The API could not be reached.");
        SuggestionResult result = service.suggest(SHELF);
        assertEquals(Status.NO_SUGGESTION, result.status());
        assertEquals(AttemptOutcome.CALL_FAILED, result.attempts().getFirst().outcome());
        assertTrue(result.message().contains("could not be reached"));
    }

    @Test
    void doesNotAskWhenThereIsNoMoveOutNoteToQuote() {
        SuggestionResult result = service.suggest(new ItemFacts("Hallway", "Coat shelf", "7 years", 4, "", 2, " "));
        assertEquals(Status.NO_SUGGESTION, result.status());
        assertTrue(model.questions.isEmpty());
    }

    @Test
    void comparesNotesWhenTheRatingIsTheSame() {
        ItemFacts lamp = new ItemFacts("Hallway", "Lamp", "", 3, "Flickers", 3, "Still flickers");
        model.answer("""
                {"quotes":["Still flickers"],"finding":"repeats_existing","reason":"The flicker was already noted.","label":"none"}""");
        SuggestionResult result = service.suggest(lamp);
        assertEquals(Job.COMPARE_NOTES, result.job());
        assertEquals(Status.REPEATS_EXISTING, result.status());
        assertNull(result.label());
        assertTrue(model.systems.getFirst().contains("same rating on both dates"));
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
