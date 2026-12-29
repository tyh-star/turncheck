package app.turncheck.eval;

import app.turncheck.ai.Job;
import app.turncheck.ai.Label;
import app.turncheck.ai.Reading;
import app.turncheck.ai.SuggestionResult;
import com.fasterxml.jackson.annotation.JsonPropertyOrder;

import java.util.List;
import java.util.stream.Collectors;

/** One record of predictions_ai.json. */
@JsonPropertyOrder({"id", "task", "prediction", "status", "reason", "evidence", "rejected_attempts"})
record Prediction(String id, String task, String prediction, String status, String reason, List<String> evidence,
                  List<RejectedAttempt> rejected_attempts) {

    @JsonPropertyOrder({"raw_output", "check"})
    record RejectedAttempt(String raw_output, String check) {
    }

    /** Only for a finished result. A failed service has no prediction, so the caller must stop first. */
    static Prediction of(CaseFile.Case item, SuggestionResult result) {
        boolean ok = switch (result.status()) {
            case SUGGESTED, REPEATS_EXISTING -> true;
            case READINGS_DIFFER, NO_SUGGESTION -> false;
            case READING_FAILED -> throw new IllegalArgumentException("A failed reading is not an answer.");
        };
        Reading first = ok ? result.readings().getFirst() : null;
        return new Prediction(item.id(), item.sameRating() ? "new_problem" : "label",
                ok ? answer(item, first) : null,
                ok ? "ok" : "no_suggestion",
                ok ? first.reason() : why(result),
                ok ? first.quotes() : List.of(),
                result.readings().stream().flatMap(r -> r.attempts().stream())
                        .filter(a -> a.outcome() == Reading.AttemptOutcome.REJECTED)
                        .map(a -> new RejectedAttempt(a.rawOutput(), a.failures().stream()
                                .map(f -> f.check() + ": " + f.detail()).collect(Collectors.joining("; "))))
                        .toList());
    }

    static Prediction notAsked(CaseFile.Case item) {
        return new Prediction(item.id(), "new_problem", null, "no_suggestion",
                "There is no move-out note, so there is nothing to compare. The AI was not asked.", List.of(), List.of());
    }

    private static String answer(CaseFile.Case item, Reading reading) {
        if (item.sameRating()) {
            return reading.status() == Reading.Status.NOTHING_NEW ? "no change" : "new problem";
        }
        return words(reading.label());
    }

    /** The message, followed by every reading that passed the checks, in full. */
    private static String why(SuggestionResult result) {
        return result.message() + result.readings().stream().filter(Reading::valid)
                .map(r -> " Reading " + r.number() + ": "
                        + (r.status() == Reading.Status.NOTHING_NEW ? "no change"
                        : (result.job() == Job.COMPARE_NOTES ? "new problem, " : "") + words(r.label()))
                        + ". " + r.reason() + " Evidence: "
                        + r.quotes().stream().map(q -> "\"" + q + "\"").collect(Collectors.joining(", ")) + ".")
                .collect(Collectors.joining());
    }

    private static String words(Label label) {
        return label.wire().replace('_', ' ');
    }
}
