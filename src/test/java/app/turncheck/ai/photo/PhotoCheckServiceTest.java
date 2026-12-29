package app.turncheck.ai.photo;

import app.turncheck.ai.LabelModel.Image;
import app.turncheck.ai.LabelModel.Part;
import app.turncheck.ai.LabelModel.Text;
import app.turncheck.ai.Reading.AttemptOutcome;
import app.turncheck.ai.ScriptedModel;
import app.turncheck.ai.photo.PhotoResult.Merged;
import app.turncheck.ai.photo.PhotoResult.Status;
import org.junit.jupiter.api.Test;

import java.util.Collections;
import java.util.List;
import java.util.stream.Collectors;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

class PhotoCheckServiceTest {

    private static final PhotoFile PHOTO = new PhotoFile(new byte[]{1}, 1000, 500);

    private final ScriptedModel model = new ScriptedModel();
    private final PhotoCheckService service = new PhotoCheckService(model);

    private static PhotoFacts facts(int moveIn, int moveOut) {
        return new PhotoFacts("Hallway", "Coat shelf", "Clean", "Bracket bent",
                Collections.nCopies(moveIn, PHOTO), Collections.nCopies(moveOut, PHOTO));
    }

    private static String answer(String view, String... findings) {
        return "{\"view\":\"" + view + "\",\"findings\":[" + String.join(",", findings) + "]}";
    }

    private static String finding(String photo, int x, int y, String seen, String quote) {
        return """
                {"photo":"%s","seen":"%s","box":{"x1":%d,"y1":%d,"x2":%d,"y2":%d},"check":"Look closely","note_quote":%s}"""
                .formatted(photo, seen, x, y, x + 100, y + 100, quote == null ? "null" : "\"" + quote + "\"");
    }

    private static List<String> seen(PhotoResult result) {
        return result.findings().stream().map(m -> m.finding().seen() + " " + m.readings()).toList();
    }

    @Test
    void putsWhatBothReadingsSawFirst() {
        model.photoAnswer(1, answer("same_spot", finding("move_out_1", 0, 0, "Dirt", null), finding("move_out_1", 500, 200, "Crack", null)));
        model.photoAnswer(2, answer("same_spot", finding("departure_1", 540, 230, "Line", "Bracket"), finding("departure_1", 800, 0, "Stain", null)));
        PhotoResult result = service.check(facts(1, 1));

        assertEquals(Status.BOTH_READINGS, result.status());
        assertEquals(View.SAME_SPOT, result.view());
        assertEquals(List.of("Crack 2", "Dirt 1", "Stain 1"), seen(result));
        assertEquals("Bracket", result.findings().getFirst().finding().noteQuote(), "either reading may find the words in the note");
        assertEquals(new Box(0.5, 0.4, 0.1, 0.2), result.findings().getFirst().finding().box(), "pixels become fractions of the photo");
    }

    @Test
    void neverMatchesPlacesOnTwoPhotosAndShowsThreeAtMost() {
        model.photoAnswer(1, answer("different_spot", finding("move_out_1", 0, 0, "A", null), finding("move_out_1", 300, 0, "B", null)));
        model.photoAnswer(2, answer("different_spot", finding("departure_2", 0, 0, "C", null), finding("departure_2", 300, 0, "D", null)));
        PhotoResult result = service.check(facts(1, 2));
        assertEquals(List.of("A 1", "C 1", "B 1"), seen(result));
        assertEquals(1, result.findings().get(1).finding().photo());
    }

    @Test
    void anEmptyListIsAResult() {
        model.photoAnswer(1, answer("no_move_in_photo")).photoAnswer(2, answer("no_move_in_photo"));
        PhotoResult result = service.check(facts(0, 1));
        assertEquals(Status.BOTH_READINGS, result.status());
        assertEquals(List.of(), result.findings());
        assertNull(result.message());
    }

    @Test
    void doesNotChooseBetweenTwoViews() {
        model.photoAnswer(1, answer("same_spot")).photoAnswer(2, answer("different_spot"));
        assertNull(service.check(facts(1, 1)).view());
    }

    @Test
    void callsNothingNewWhenOnlyOneReadingSeesTheSameSpot() {
        model.photoAnswer(1, answer("same_spot", finding("move_out_1", 0, 0, "New dent", null), finding("move_out_1", 300, 0, "New stain", null),
                finding("move_out_1", 600, 0, "Loose screw", null)));
        model.photoAnswer(2, answer("different_spot", finding("departure_1", 0, 0, "Dent", null)));
        assertEquals(List.of("Dent 2", "Loose screw 1"), seen(service.check(facts(1, 1))));
    }

    @Test
    void keepsARejectedAnswerAndAsksOnceMore() {
        String bad = answer("same_spot", finding("move_out_1", 0, 0, "Damage by the tenant", null));
        model.photoAnswer(1, bad).photoAnswer(1, answer("same_spot", finding("move_out_1", 0, 0, "Dent", null)));
        model.photoAnswer(2, bad.replace("move_out_1", "departure_1")).photoAnswer(2, "not json");
        PhotoResult result = service.check(facts(1, 1));

        assertEquals(Status.ONE_READING, result.status());
        assertEquals(List.of("Dent 1"), seen(result));
        assertTrue(result.message().contains("did not pass"));
        var attempts = result.readings().getFirst().attempts();
        assertEquals(List.of(AttemptOutcome.REJECTED, AttemptOutcome.PASSED), attempts.stream().map(a -> a.outcome()).toList());
        assertEquals(bad, attempts.getFirst().rawOutput());
        assertEquals(List.of("label", "responsibility"), attempts.getFirst().failures().stream().map(f -> f.check()).toList());
        assertEquals(PhotoReading.Status.REJECTED, result.readings().get(1).status());
        String again = words(model.photoQuestions.get(1).get(1));
        assertTrue(again.contains("Damage by the tenant") && again.contains("must not name or hint at a label"));
        assertFalse(words(model.photoQuestions.get(2).getFirst()).contains("rejected"), "the readings know nothing of each other");
    }

    @Test
    void aFailedCallInventsNothing() {
        model.photoFail(1, "The AI did not answer in time.").photoAnswer(2, answer("same_spot", finding("departure_1", 0, 0, "Dent", null)));
        PhotoResult one = service.check(facts(1, 1));
        assertEquals(Status.ONE_READING, one.status());
        assertEquals("The AI did not answer in time.", one.message());

        model.photoFail(1, "The API could not be reached.").photoFail(2, "The API could not be reached.");
        PhotoResult none = service.check(facts(1, 1));
        assertEquals(Status.FAILED, none.status());
        assertEquals(List.<Merged>of(), none.findings());
        assertNull(none.view());
    }

    @Test
    void sendsTheNotesAndTwoPhotosPerDateButNoRating() {
        model.photoAnswer(1, answer("same_spot")).photoAnswer(2, answer("same_spot"));
        service.check(facts(3, 3));
        for (int reading = 1; reading <= 2; reading++) {
            List<Part> question = model.photoQuestions.get(reading).getFirst();
            assertEquals(4, question.stream().filter(p -> p instanceof Image).count());
            String text = words(question);
            for (String part : List.of("Hallway", "Coat shelf", "Clean", "Bracket bent", "1000 x 500 pixels")) {
                assertTrue(text.contains(part), part);
            }
            assertFalse((text + PhotoPrompts.system(reading)).toLowerCase().matches("(?s).*\\b(rating|rated|score)\\b.*"));
        }
    }

    @Test
    void worksWithNothingButAPhoto() {
        model.photoAnswer(1, answer("no_move_in_photo")).photoAnswer(2, answer("no_move_in_photo"));
        assertEquals(Status.BOTH_READINGS, service.check(new PhotoFacts("", "", "", "", List.of(), List.of(PHOTO))).status());
    }

    private static String words(List<Part> question) {
        return question.stream().filter(p -> p instanceof Text).map(p -> ((Text) p).text()).collect(Collectors.joining("\n"));
    }
}
