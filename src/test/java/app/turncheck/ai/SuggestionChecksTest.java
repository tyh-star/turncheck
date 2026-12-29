package app.turncheck.ai;

import app.turncheck.ai.SuggestionChecks.Failure;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;

import java.util.List;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

/** All items here are invented for the tests. */
class SuggestionChecksTest {

    private static final ItemFacts SHELF = new ItemFacts("Hallway", "Coat shelf", "7 years", 4, "Solid, small mark",
            2, "Three brackets bent, shelf leans 5 cm to the left");
    private static final ItemFacts LAMP = new ItemFacts("Hallway", "Ceiling lamp", "3 years", 3, "Flickers sometimes",
            3, "Glass shade has a new crack");

    private static List<String> failed(Job job, ItemFacts facts, ModelAnswer answer) {
        return SuggestionChecks.check(job, facts, answer).stream().map(Failure::check).toList();
    }

    private static List<String> failedShelf(String label, String reason, String... quotes) {
        return failed(Job.LABEL_WORSE_ITEM, SHELF, new ModelAnswer(label, null, reason, List.of(quotes)));
    }

    @Test
    void acceptsAnAnswerThatFollowsEveryRule() {
        assertEquals(List.of(), failedShelf("damage", "Bent brackets and a leaning shelf go beyond everyday use.",
                "Three brackets bent", "Solid", "7 years"));
    }

    // ---- check 1: label ----

    @ParameterizedTest
    @ValueSource(strings = {"wear_and_tear", "Damage", "", "none", "tenant_damage"})
    void rejectsALabelThatIsNotAllowed(String label) {
        assertEquals(List.of("label"), failedShelf(label, "The brackets are bent.", "brackets bent"));
    }

    @Test
    void rejectsAMissingLabel() {
        assertEquals(List.of("label"), failedShelf(null, "The brackets are bent.", "brackets bent"));
    }

    @Test
    void aNewIssueNeedsALabelAndARepeatedConditionMustNotHaveOne() {
        assertEquals(List.of(), failed(Job.COMPARE_NOTES, LAMP,
                new ModelAnswer("damage", "new_issue", "The crack was not noted before.", List.of("new crack"))));
        assertEquals(List.of("label"), failed(Job.COMPARE_NOTES, LAMP,
                new ModelAnswer("none", "new_issue", "The crack was not noted before.", List.of("new crack"))));
        assertEquals(List.of(), failed(Job.COMPARE_NOTES, LAMP,
                new ModelAnswer("none", "repeats_existing", "Nothing else is described.", List.of("Glass shade"))));
        assertEquals(List.of("label"), failed(Job.COMPARE_NOTES, LAMP,
                new ModelAnswer("damage", "repeats_existing", "Nothing else is described.", List.of("Glass shade"))));
        assertEquals(List.of("label"), failed(Job.COMPARE_NOTES, LAMP,
                new ModelAnswer("damage", "maybe", "Nothing else is described.", List.of("Glass shade"))));
    }

    // ---- check 2: quotes ----

    @Test
    void rejectsAnInventedQuote() {
        List<Failure> failures = SuggestionChecks.check(Job.LABEL_WORSE_ITEM, SHELF, new ModelAnswer("damage", null,
                "The brackets are bent.", List.of("brackets bent", "kicked by the tenant")));
        assertEquals(1, failures.size());
        assertEquals("quote", failures.getFirst().check());
        assertTrue(failures.getFirst().detail().contains("kicked by the tenant"));
    }

    @ParameterizedTest
    @ValueSource(strings = {
            "three brackets bent",         // changed capital letter
            "Three brackets were bent",    // extra word
            "Three brackets bent.",        // extra punctuation
            "rackets bent",                // starts inside a word
            "shelf leans 5 c",             // ends inside a word
            " brackets bent",              // padded
            "Coat shelf",                  // the item's name is not evidence
            ""})
    void rejectsAQuoteThatIsNotLetterForLetter(String quote) {
        assertTrue(failedShelf("damage", "The brackets are bent.", "shelf leans", quote).contains("quote"));
    }

    @Test
    void needsAtLeastOneQuoteFromTheMoveOutNote() {
        assertEquals(List.of("quote"), failedShelf("normal_wear", "The shelf is older.", "7 years", "small mark"));
        assertEquals(List.of("quote"), failedShelf("normal_wear", "The shelf is older."));
    }

    // ---- check 3: reason ----

    @ParameterizedTest
    @ValueSource(strings = {
            "The shelf leans 6 cm.",
            "The shelf is 9 years old.",
            "Four brackets are bent.",
            "The shelf leans 5.5 cm.",
            "About twenty marks are visible."})
    void rejectsANumberThatIsNotInTheRecord(String reason) {
        assertEquals(List.of("number"), failedShelf("damage", reason, "brackets bent"));
    }

    @ParameterizedTest
    @ValueSource(strings = {
            "The shelf leans 5 cm and 3 brackets are bent.",
            "All three brackets are bent on a 7-year-old shelf.",
            "The rating fell from 4 to 2.",
            "The score fell from 4 to 2.",
            "It scored 4 on arrival.",
            "One bracket or more gave way."})
    void allowsNumbersFromTheRecordAsDigitsOrWords(String reason) {
        assertEquals(List.of(), failedShelf("damage", reason, "brackets bent"));
    }

    @ParameterizedTest
    @ValueSource(strings = {
            "The tenant should pay for the brackets.",
            "The repair cost is likely low.",
            "The tenant is responsible for the bent brackets.",
            "This is the landlord's responsibility.",
            "It can be deducted from the deposit.",
            "The tenant is liable.",
            "Legally this is damage.",
            "The tenant is at fault.",
            "The bend is the tenant\u2019s fault.",
            "Replacement is about $ and small.",
            "The tenant can be CHARGED."})
    void rejectsWhoPaysCostOrLegalResponsibility(String reason) {
        assertTrue(failedShelf("damage", reason, "brackets bent").contains("responsibility"), reason);
    }

    @ParameterizedTest
    @ValueSource(strings = {
            "The landlord needs to fix the loose bracket.",
            "The tenant's use went beyond everyday wear.",
            "A faulty bracket was not displayed before.",
            "The lawn-side shelf leans."})
    void allowsTheWordsTheLabelRulesUse(String reason) {
        assertEquals(List.of(), failedShelf("maintenance", reason, "brackets bent"), reason);
    }

    @Test
    void rejectsAnEmptyReason() {
        assertEquals(List.of("reason"), failedShelf("damage", "  ", "brackets bent"));
    }

    @Test
    void reportsEveryProblemAtOnce() {
        List<String> failures = failedShelf("broken", "The tenant must pay 300 dollars.", "smashed");
        assertTrue(failures.containsAll(List.of("label", "quote", "number", "responsibility")));
        assertFalse(failures.isEmpty());
    }

    @Test
    void aNumberInTheRoomNameIsPartOfTheRecord() {
        ItemFacts lamp = new ItemFacts("Studio 9", "Lamp", "", 4, "", 2, "Cord cut");
        assertEquals(List.of(), failed(Job.LABEL_WORSE_ITEM, lamp,
                new ModelAnswer("damage", null, "The lamp in Studio 9 has a cut cord.", List.of("Cord cut"))));
        assertEquals(List.of("number"), failed(Job.LABEL_WORSE_ITEM, lamp,
                new ModelAnswer("damage", null, "The lamp in Studio 8 has a cut cord.", List.of("Cord cut"))));
    }
}
