package app.turncheck.ai.photo;

import app.turncheck.ai.SuggestionChecks.Failure;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;

import java.util.Collections;
import java.util.List;

import static org.junit.jupiter.api.Assertions.assertEquals;

class PhotoChecksTest {

    private static final PhotoFile PHOTO = new PhotoFile(new byte[0], 1000, 800);
    private static final Box BOX = new Box(0.1, 0.1, 0.2, 0.2);
    private static final PhotoFacts BOTH = facts(1);
    private static final PhotoFacts OUT_ONLY = facts(0);

    private static PhotoFacts facts(int moveIn) {
        return new PhotoFacts("Hallway", "Coat shelf", "Fine", "Left bracket is bent", Collections.nCopies(moveIn, PHOTO), List.of(PHOTO));
    }

    private static List<String> rejected(PhotoFacts facts, String view, Box box, String seen, String check, String quote) {
        return PhotoChecks.check(facts, new PhotoAnswer(view, List.of(new Finding(0, box, seen, check, quote))))
                .stream().map(Failure::check).toList();
    }

    private static List<String> text(String seen) {
        return rejected(BOTH, "different_spot", BOX, seen, "Press on it", null);
    }

    @Test
    void acceptsAGoodAnswerAndAnEmptyOne() {
        assertEquals(List.of(), rejected(BOTH, "same_spot", BOX, "Bent bracket on the left", "Push the shelf gently", "bracket is bent"));
        assertEquals(List.of(), PhotoChecks.check(OUT_ONLY, new PhotoAnswer("no_move_in_photo", List.of())));
    }

    @Test
    void keepsBoxesInsideThePhotoAndSmallerThanHalfOfIt() {
        assertEquals(List.of(), rejected(BOTH, "different_spot", Box.ofPixels(600, 400, 1000, 800, PHOTO), "Stain", "Rub it", null));
        assertEquals(List.of("box"), rejected(BOTH, "different_spot", Box.ofPixels(600, 400, 1001, 800, PHOTO), "Stain", "Rub it", null));
        assertEquals(List.of("box"), rejected(BOTH, "different_spot", Box.ofPixels(-1, 0, 100, 100, PHOTO), "Stain", "Rub it", null));
        assertEquals(List.of("box"), rejected(BOTH, "different_spot", Box.ofPixels(50, 50, 50, 90, PHOTO), "Stain", "Rub it", null));
        assertEquals(List.of("box"), rejected(BOTH, "different_spot", null, "Stain", "Rub it", null));
        assertEquals(List.of(), rejected(BOTH, "different_spot", Box.ofPixels(0, 0, 500, 800, PHOTO), "Stain", "Rub it", null));
        assertEquals(List.of("box"), rejected(BOTH, "different_spot", Box.ofPixels(0, 0, 501, 800, PHOTO), "Stain", "Rub it", null));
    }

    @Test
    void acceptsOnlyWordsFromTheMoveOutNoteAsAQuote() {
        for (String quote : List.of("Bracket is bent", "bracket was bent", "Fine", "rack", "")) {
            assertEquals(List.of("quote"), rejected(BOTH, "different_spot", BOX, "Bent bracket", "Push it", quote), quote);
        }
    }

    @ParameterizedTest
    @ValueSource(strings = {"Normal wear on the edge", "Signs of wear", "Water damage near the pipe", "Damaged edge", "Needs maintenance"})
    void rejectsTheLabels(String seen) {
        assertEquals(List.of("label"), text(seen));
    }

    @ParameterizedTest
    @ValueSource(strings = {"Hole the tenant left", "Scratches from a dog", "Someone hit the wall", "Dent, costly to fix",
            "Stain nobody pays for", "Taken from the security deposit", "Careless paint job"})
    void rejectsCostAndPeople(String seen) {
        assertEquals(List.of("responsibility"), text(seen));
    }

    @ParameterizedTest
    @ValueSource(strings = {"Worn, dull area by the door", "White deposits around the tap", "Crack running to the corner",
            "Dark line under the renewed sealant", "Screw missing in the hinge"})
    void acceptsPlainDescriptions(String seen) {
        assertEquals(List.of(), text(seen));
    }

    @ParameterizedTest
    @ValueSource(strings = {"New crack in the corner", "A recent stain", "Chip not visible at move-in", "Stain that appeared on the wall",
            "Hole that wasn’t there at move-in"})
    void callsSomethingNewOnlyWhenThePhotosShowTheSameSpot(String seen) {
        assertEquals(List.of("new"), text(seen));
        assertEquals(List.of("new"), rejected(OUT_ONLY, "no_move_in_photo", BOX, "Mark", seen, null));
        assertEquals(List.of(), rejected(BOTH, "same_spot", BOX, seen, "Press on it", null));
    }

    @Test
    void theViewHasToFitTheRecord() {
        assertEquals(List.of("view"), rejected(OUT_ONLY, "same_spot", BOX, "Mark", "Rub it", null));
        assertEquals(List.of("view"), rejected(OUT_ONLY, "different_spot", BOX, "Mark", "Rub it", null));
        assertEquals(List.of("view"), rejected(BOTH, "no_move_in_photo", BOX, "Mark", "Rub it", null));
        assertEquals(List.of("view"), rejected(BOTH, "maybe", BOX, "Mark", "Rub it", null));
        assertEquals(List.of("view"), rejected(BOTH, null, BOX, "Mark", "Rub it", null));
    }

    @Test
    void holdsTheAnswerToItsShape() {
        assertEquals(List.of("output"), text(""));
        assertEquals(List.of("output"), text("one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen"));
        Finding good = new Finding(0, BOX, "Mark", "Rub it", null);
        assertEquals("output", PhotoChecks.check(BOTH, new PhotoAnswer("same_spot", Collections.nCopies(4, good))).getFirst().check());
        assertEquals("output", PhotoChecks.check(BOTH, new PhotoAnswer("same_spot",
                List.of(new Finding(1, BOX, "Mark", "Rub it", null)))).getFirst().check());
    }
}
