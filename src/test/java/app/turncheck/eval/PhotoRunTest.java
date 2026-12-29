package app.turncheck.eval;

import app.turncheck.ai.LabelModel.Image;
import app.turncheck.ai.LabelModel.Text;
import app.turncheck.ai.ScriptedModel;
import app.turncheck.ai.photo.PhotoCheckService;
import app.turncheck.inspection.TestFiles;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.PrintStream;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.List;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

class PhotoRunTest {

    private static final String NOTHING = "{\"view\":\"no_move_in_photo\",\"findings\":[]}";

    @TempDir
    Path photos;
    @TempDir
    Path results;
    private final ScriptedModel model = new ScriptedModel();
    private final ByteArrayOutputStream printed = new ByteArrayOutputStream();

    @BeforeEach
    void twoPhotos() throws IOException {
        Files.write(photos.resolve("P02.jpg"), TestFiles.jpeg(100, 50));
        Files.write(photos.resolve("P01.jpg"), TestFiles.jpeg(200, 100));
        Files.writeString(photos.resolve("answers.csv"), "secret answers");
    }

    private static String dent(String photo, String seen) {
        return """
                {"view":"no_move_in_photo","findings":[{"photo":"%s","seen":"%s","box":{"x1":20,"y1":10,"x2":30,"y2":20},"check":"Feel it","note_quote":null}]}"""
                .formatted(photo, seen);
    }

    private void run() throws IOException {
        new PhotoRun(new PhotoCheckService(model), "medium", "abc123", 1, new PrintStream(printed, true, StandardCharsets.UTF_8))
                .run(photos, results);
    }

    private JsonNode predictions() {
        return JsonMapper.builder().build().readTree(results.resolve(PhotoRun.PREDICTIONS).toFile());
    }

    @Test
    void writesTheAgreedShapeAndSendsNothingButThePhoto() throws IOException {
        String bad = dent("move_out_1", "Damage");
        model.photoAnswer(1, bad).photoAnswer(1, dent("move_out_1", "Dent")).photoAnswer(2, dent("departure_1", "Small dent"))
                .photoAnswer(1, NOTHING).photoAnswer(2, NOTHING);
        run();
        JsonNode first = predictions().get(0);
        assertEquals(List.of("id", "status", "findings", "rejected_attempts"), List.copyOf(first.propertyNames()));
        assertEquals("""
                [{"box":{"x":0.1,"y":0.1,"w":0.05,"h":0.1},"seen":"Dent","check":"Feel it","readings":2}]""", first.get("findings").toString());
        assertEquals(bad, first.get("rejected_attempts").get(0).get("raw_output").asString());
        assertEquals("P02", predictions().get(1).get("id").asString());
        assertEquals("ok", predictions().get(1).get("status").asString());
        assertTrue(predictions().get(1).get("findings").isEmpty());

        var question = model.photoQuestions.get(1).getFirst();
        assertEquals(1, question.stream().filter(p -> p instanceof Image).count());
        String words = question.stream().filter(p -> p instanceof Text).map(p -> ((Text) p).text()).toList().toString();
        assertFalse(words.contains("P01"), "the file name is not sent");
        assertTrue(words.contains("<item></item>") && words.contains("<move_out_note></move_out_note>"));
        assertTrue(printed.toString(StandardCharsets.UTF_8).contains("Not used and not sent: answers.csv"));

        run();
        assertEquals(2, model.photoQuestions.get(2).size(), "a finished run asks nothing again");
    }

    @Test
    void asksAgainOnlyWhenTheServiceGaveNoAnswer() throws IOException {
        model.photoAnswer(1, "no").photoAnswer(1, "no").photoAnswer(2, "no").photoAnswer(2, "no");
        model.photoFail(1, "The API could not be reached.").photoFail(2, "The API could not be reached.");
        assertTrue(assertThrows(EvaluationException.class, this::run).getMessage().contains("1 of 2 photos"));
        assertEquals("failed", predictions().get(0).get("status").asString());
        assertEquals(4, predictions().get(0).get("rejected_attempts").size());
        assertEquals("failed", predictions().get(1).get("status").asString());
        assertTrue(predictions().get(1).get("rejected_attempts").get(0).get("raw_output").isNull());

        model.photoAnswer(1, NOTHING).photoAnswer(2, NOTHING);
        run();
        assertEquals("failed", predictions().get(0).get("status").asString(), "a rejected answer is a result");
        assertEquals("ok", predictions().get(1).get("status").asString());
    }

    @Test
    void neverMixesTwoRuns() throws IOException {
        for (int i = 0; i < 2; i++) {
            model.photoAnswer(1, NOTHING).photoAnswer(2, NOTHING);
        }
        run();
        String before = Files.readString(results.resolve(PhotoRun.PREDICTIONS));
        Files.write(photos.resolve("P03.jpg"), TestFiles.jpeg(100, 100));
        assertTrue(assertThrows(EvaluationException.class, this::run).getMessage().contains("belong to a run with other photos"));
        assertEquals(before, Files.readString(results.resolve(PhotoRun.PREDICTIONS)));
    }

    @Test
    void sendsNothingWhenAPhotoCannotBeRead() throws IOException {
        Files.writeString(photos.resolve("P03.jpg"), "not a photo");
        assertTrue(assertThrows(EvaluationException.class, this::run).getMessage().startsWith("P03.jpg: "));
        assertTrue(model.photoQuestions.isEmpty());
        assertFalse(Files.exists(results.resolve(PhotoRun.PREDICTIONS)));
    }
}
