package app.turncheck.ai;

import app.turncheck.ai.LabelModel.ModelCallException;
import app.turncheck.ai.LabelModel.Reply;
import app.turncheck.ai.SuggestionChecks.Failure;
import app.turncheck.ai.SuggestionResult.Attempt;
import app.turncheck.ai.SuggestionResult.AttemptOutcome;
import app.turncheck.ai.SuggestionResult.Status;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Service;
import tools.jackson.core.JacksonException;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

import java.util.ArrayList;
import java.util.List;

/**
 * The only place where the AI labels anything. The app and any evaluation runner call {@link #suggest},
 * so both use the same prompt, the same checks and the same single retry.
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

    /** Never throws for a bad answer or a failed call: both are recorded in the result. */
    public SuggestionResult suggest(ItemFacts facts) {
        Job job = facts.job().orElseThrow(() ->
                new IllegalArgumentException("This item needs no suggestion: " + facts.item()));
        if (facts.moveOutNote().isEmpty()) {
            return none(job, "There is no move-out note, so there is nothing to base a suggestion on.", List.of());
        }

        List<Attempt> attempts = new ArrayList<>();
        String question = Prompts.user(facts);
        for (int number = 1; number <= MAX_ATTEMPTS; number++) {
            Reply reply;
            try {
                reply = model.ask(Prompts.system(job), question, Prompts.schema(job));
            } catch (ModelCallException e) {
                log.warn("AI call failed for \"{} / {}\": {} Cause: {}", facts.room(), facts.item(), e.getMessage(),
                        rootCause(e));
                attempts.add(new Attempt(number, AttemptOutcome.CALL_FAILED, "", null, model.modelId(),
                        List.of(new Failure("call", e.getMessage()))));
                return none(job, "The AI request failed: " + e.getMessage(), attempts);
            }

            List<Failure> failures = new ArrayList<>();
            ModelAnswer answer = read(reply, failures);
            if (answer != null) {
                failures.addAll(SuggestionChecks.check(job, facts, answer));
            }
            if (failures.isEmpty()) {
                attempts.add(new Attempt(number, AttemptOutcome.PASSED, reply.text(), reply.stopReason(),
                        reply.model(), List.of()));
                boolean repeats = ModelAnswer.REPEATS_EXISTING.equals(answer.finding());
                return new SuggestionResult(job, repeats ? Status.REPEATS_EXISTING : Status.SUGGESTED,
                        repeats ? null : Label.fromWire(answer.label()).orElseThrow(),
                        answer.reason().strip(), answer.quotes(), null, reply.model(), List.copyOf(attempts));
            }
            log.warn("AI answer {} of {} rejected for \"{} / {}\": {}", number, MAX_ATTEMPTS, facts.room(),
                    facts.item(), failures.stream().map(Failure::detail).toList());
            attempts.add(new Attempt(number, AttemptOutcome.REJECTED, reply.text(), reply.stopReason(),
                    reply.model(), List.copyOf(failures)));
            question = Prompts.retry(facts, reply.text(), failures);
        }
        return none(job, "The AI answered twice, and both answers failed the automatic checks.", attempts);
    }

    private SuggestionResult none(Job job, String message, List<Attempt> attempts) {
        return new SuggestionResult(job, Status.NO_SUGGESTION, null, null, List.of(), message, model.modelId(),
                List.copyOf(attempts));
    }

    private static ModelAnswer read(Reply reply, List<Failure> failures) {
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
