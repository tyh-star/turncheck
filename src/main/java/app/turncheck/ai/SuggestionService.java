package app.turncheck.ai;

import app.turncheck.ai.LabelModel.ModelCallException;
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

/**
 * The only place where the AI labels anything. The app and the evaluation runner call {@link #suggest},
 * so both use the same two readings, the same prompts, the same checks and the same single retry.
 */
@Service
public class SuggestionService {

    static final int MAX_ATTEMPTS = 2;
    private static final Logger log = LoggerFactory.getLogger(SuggestionService.class);
    private static final JsonMapper JSON = JsonMapper.builder().build();

    private final LabelModel model;

    public SuggestionService(LabelModel model) {
        this.model = model;
    }

    public boolean available() {
        return model.available();
    }

    public String modelId() {
        return model.modelId();
    }

    public String promptVersion() {
        return Prompts.VERSION;
    }

    /** Never throws for a bad answer or a failed call: both are recorded in the result. */
    public SuggestionResult suggest(ItemFacts facts) {
        Job job = facts.job().orElseThrow(() ->
                new IllegalArgumentException("This item needs no suggestion: " + facts.item()));
        if (facts.moveOutNote().isEmpty()) {
            return SuggestionResult.notAsked(job,
                    "There is no move-out note, so there is nothing to base a suggestion on.", model.modelId());
        }
        List<Reading> readings = new ArrayList<>();
        for (int number = 1; number <= Prompts.READINGS; number++) {
            Reading reading = read(job, facts, number);
            readings.add(reading);
            if (reading.status() == Reading.Status.FAILED) {
                break; // Without both readings there is no result, so a second request would be wasted.
            }
        }
        return SuggestionResult.of(job, model.modelId(), readings);
    }

    /** One reading knows only its own earlier answer. It is never told that there is another reading. */
    private Reading read(Job job, ItemFacts facts, int reading) {
        List<Attempt> attempts = new ArrayList<>();
        String question = Prompts.user(facts, reading);
        for (int number = 1; number <= MAX_ATTEMPTS; number++) {
            Reply reply;
            try {
                reply = model.ask(Prompts.system(job, reading), question, Prompts.schema(job, reading));
            } catch (ModelCallException e) {
                log.warn("AI reading {} failed for \"{} / {}\": {} Cause: {}", reading, facts.room(), facts.item(),
                        e.getMessage(), rootCause(e));
                attempts.add(new Attempt(number, AttemptOutcome.CALL_FAILED, "", null, model.modelId(),
                        List.of(new Failure("call", e.getMessage()))));
                return unusable(reading, Reading.Status.FAILED, e.getMessage(), attempts);
            }

            List<Failure> failures = new ArrayList<>();
            ModelAnswer answer = parse(reply, failures);
            if (answer != null) {
                failures.addAll(SuggestionChecks.check(job, facts, answer));
            }
            if (failures.isEmpty()) {
                attempts.add(new Attempt(number, AttemptOutcome.PASSED, reply.text(), reply.stopReason(),
                        reply.model(), List.of()));
                boolean repeats = ModelAnswer.REPEATS_EXISTING.equals(answer.finding());
                return new Reading(reading, repeats ? Reading.Status.NOTHING_NEW : Reading.Status.LABEL,
                        repeats ? null : Label.fromWire(answer.label()).orElseThrow(),
                        answer.reason().strip(), answer.quotes(), null, reply.model(), List.copyOf(attempts));
            }
            log.warn("AI reading {}, answer {} of {} rejected for \"{} / {}\": {}", reading, number, MAX_ATTEMPTS,
                    facts.room(), facts.item(), failures.stream().map(Failure::detail).toList());
            attempts.add(new Attempt(number, AttemptOutcome.REJECTED, reply.text(), reply.stopReason(),
                    reply.model(), List.copyOf(failures)));
            question = Prompts.retry(facts, reading, reply.text(), failures);
        }
        return unusable(reading, Reading.Status.REJECTED, "Both answers failed the automatic checks.", attempts);
    }

    private Reading unusable(int reading, Reading.Status status, String message, List<Attempt> attempts) {
        return new Reading(reading, status, null, null, List.of(), message, model.modelId(), List.copyOf(attempts));
    }

    private static ModelAnswer parse(Reply reply, List<Failure> failures) {
        if (!reply.complete()) {
            failures.add(new Failure("output", "The answer was not complete (stop reason: " + reply.stopReason() + ")."));
            return null;
        }
        try {
            JsonNode root = JSON.readTree(reply.text());
            if (root == null || !root.isObject()) {
                failures.add(new Failure("output", "The answer is not a JSON object."));
                return null;
            }
            List<String> quotes = new ArrayList<>();
            for (JsonNode quote : root.path("quotes")) {
                quotes.add(quote.isString() ? quote.stringValue() : quote.toString());
            }
            return new ModelAnswer(text(root, "label"), text(root, "finding"), text(root, "reason"), quotes);
        } catch (JacksonException e) {
            failures.add(new Failure("output", "The answer is not valid JSON."));
            return null;
        }
    }

    private static String rootCause(Throwable e) {
        while (e.getCause() != null) {
            e = e.getCause();
        }
        return e.getClass().getSimpleName() + ": " + e.getMessage();
    }

    private static String text(JsonNode root, String field) {
        JsonNode value = root.path(field);
        return value.isString() ? value.stringValue() : null;
    }
}
