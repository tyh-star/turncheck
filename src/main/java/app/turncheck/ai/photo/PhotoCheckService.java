package app.turncheck.ai.photo;

import app.turncheck.ai.LabelModel;
import app.turncheck.ai.LabelModel.ModelCallException;
import app.turncheck.ai.LabelModel.Part;
import app.turncheck.ai.LabelModel.Reply;
import app.turncheck.ai.Reading.Attempt;
import app.turncheck.ai.Reading.AttemptOutcome;
import app.turncheck.ai.SuggestionChecks.Failure;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Service;
import tools.jackson.core.JacksonException;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

import java.util.ArrayList;
import java.util.List;
import java.util.concurrent.ExecutionException;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;

/**
 * Looks at one item's photos and says where to look more closely. It never suggests a label. The app and the
 * runner for the blind photo test both call {@link #check}.
 */
@Service
public class PhotoCheckService {

    static final int MAX_ATTEMPTS = 2;
    private static final Logger log = LoggerFactory.getLogger(PhotoCheckService.class);
    private static final JsonMapper JSON = JsonMapper.builder().build();

    private final LabelModel model;

    public PhotoCheckService(LabelModel model) {
        this.model = model;
    }

    public boolean available() {
        return model.available();
    }

    public String modelId() {
        return model.modelId();
    }

    public String promptVersion() {
        return PhotoPrompts.VERSION;
    }

    /**
     * Never throws for a bad answer or a failed call: both are recorded in the result. The two readings run at the
     * same time, because somebody in the room is waiting. Neither knows about the other.
     */
    public PhotoResult check(PhotoFacts facts) {
        try (ExecutorService pool = Executors.newVirtualThreadPerTaskExecutor()) {
            List<Future<PhotoReading>> running = new ArrayList<>();
            for (int number = 1; number <= PhotoPrompts.READINGS; number++) {
                int reading = number;
                running.add(pool.submit(() -> read(facts, reading)));
            }
            List<PhotoReading> readings = new ArrayList<>();
            for (Future<PhotoReading> each : running) {
                readings.add(each.get());
            }
            return PhotoResult.of(readings, model.modelId(), PhotoPrompts.VERSION);
        } catch (ExecutionException e) {
            throw new IllegalStateException(e.getCause());
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
            throw new IllegalStateException(e);
        }
    }

    private PhotoReading read(PhotoFacts facts, int reading) {
        List<Attempt> attempts = new ArrayList<>();
        List<Part> question = PhotoPrompts.question(facts, reading);
        for (int number = 1; number <= MAX_ATTEMPTS; number++) {
            Reply reply;
            try {
                reply = model.askAboutPhotos(PhotoPrompts.system(reading), question, PhotoPrompts.schema(facts, reading));
            } catch (ModelCallException e) {
                log.warn("Photo reading {} failed for \"{} / {}\": {}", reading, facts.room(), facts.item(), e.getMessage(), e.getCause());
                attempts.add(new Attempt(number, AttemptOutcome.CALL_FAILED, "", null, model.modelId(),
                        List.of(new Failure("call", e.getMessage()))));
                return new PhotoReading(reading, PhotoReading.Status.FAILED, null, List.of(), e.getMessage(), List.copyOf(attempts));
            }

            List<Failure> failures = new ArrayList<>();
            PhotoAnswer answer = parse(reply, facts, reading, failures);
            if (answer != null) {
                failures.addAll(PhotoChecks.check(facts, answer));
            }
            if (failures.isEmpty()) {
                attempts.add(new Attempt(number, AttemptOutcome.PASSED, reply.text(), reply.stopReason(), reply.model(), List.of()));
                return new PhotoReading(reading, PhotoReading.Status.OK, View.fromWire(answer.view()).orElseThrow(),
                        answer.findings(), null, List.copyOf(attempts));
            }
            log.warn("Photo reading {}, answer {} of {} rejected for \"{} / {}\": {}", reading, number, MAX_ATTEMPTS,
                    facts.room(), facts.item(), failures.stream().map(Failure::detail).toList());
            attempts.add(new Attempt(number, AttemptOutcome.REJECTED, reply.text(), reply.stopReason(), reply.model(),
                    List.copyOf(failures)));
            question = PhotoPrompts.retry(facts, reading, reply.text(), failures);
        }
        return new PhotoReading(reading, PhotoReading.Status.REJECTED, null, List.of(),
                "Its answers did not pass the automatic checks.", List.copyOf(attempts));
    }

    /** Reads the JSON and turns pixels into fractions. Anything that is missing is left for the checks to report. */
    private static PhotoAnswer parse(Reply reply, PhotoFacts facts, int reading, List<Failure> failures) {
        if (!reply.complete()) {
            failures.add(new Failure("output", "The answer was not complete (stop reason: " + reply.stopReason() + ")."));
            return null;
        }
        try {
            JsonNode root = JSON.readTree(reply.text());
            if (root == null || !root.path("findings").isArray()) {
                failures.add(new Failure("output", "The answer has no list of findings."));
                return null;
            }
            List<Finding> findings = new ArrayList<>();
            for (JsonNode node : root.path("findings")) {
                int photo = -1;
                for (int i = 0; i < facts.moveOutPhotos().size(); i++) {
                    photo = PhotoPrompts.photoName(i, reading).equals(text(node, "photo")) ? i : photo;
                }
                JsonNode box = node.path("box");
                boolean complete = photo >= 0 && List.of("x1", "y1", "x2", "y2").stream().allMatch(name -> box.path(name).isNumber());
                findings.add(new Finding(photo, !complete ? null : Box.ofPixels(box.path("x1").doubleValue(),
                        box.path("y1").doubleValue(), box.path("x2").doubleValue(), box.path("y2").doubleValue(),
                        facts.moveOutPhotos().get(photo)), text(node, "seen"), text(node, "check"), text(node, "note_quote")));
            }
            return new PhotoAnswer(text(root, "view"), findings);
        } catch (JacksonException e) {
            failures.add(new Failure("output", "The answer is not valid JSON."));
            return null;
        }
    }

    private static String text(JsonNode node, String field) {
        JsonNode value = node.path(field);
        return value.isString() ? value.stringValue().strip() : null;
    }
}
