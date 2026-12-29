package app.turncheck.ai;

import java.util.List;

/**
 * What came out of the AI step for one item: two readings, and what they add up to.
 *
 * @param label    the label both readings gave; null unless status is SUGGESTED
 * @param message  plain explanation when there is no suggestion
 * @param readings what each reading said; empty when the AI was not asked
 */
public record SuggestionResult(Job job, Status status, Label label, String message, String model,
                               String promptVersion, List<Reading> readings) {

    public enum Status {
        /** Both readings gave the same label. For COMPARE_NOTES this also means "same rating, new issue". */
        SUGGESTED,
        /** COMPARE_NOTES only: both readings found that the move-out note repeats an old condition. */
        REPEATS_EXISTING,
        /** Two different answers, or only one that passed the checks. Nothing is suggested. */
        READINGS_DIFFER,
        /** No answer passed the checks, or there was nothing to read. A person has to judge. */
        NO_SUGGESTION,
        /** The service failed. This is never treated as a disagreement or as an answer. */
        READING_FAILED
    }

    static SuggestionResult notAsked(Job job, String message, String model) {
        return new SuggestionResult(job, Status.NO_SUGGESTION, null, message, model, Prompts.VERSION, List.of());
    }

    static SuggestionResult of(Job job, String model, List<Reading> readings) {
        Status status;
        Label label = null;
        String message = null;
        Reading failed = readings.stream().filter(r -> r.status() == Reading.Status.FAILED).findFirst().orElse(null);
        List<Reading> valid = readings.stream().filter(Reading::valid).toList();
        if (failed != null) {
            status = Status.READING_FAILED;
            message = (failed.number() == 1 ? "The first reading failed. " : "The second reading failed. ") + failed.message();
        } else if (valid.isEmpty()) {
            status = Status.NO_SUGGESTION;
            message = "Neither reading passed the automatic checks.";
        } else if (valid.size() == 1) {
            status = Status.READINGS_DIFFER;
            message = "Only one of the two readings passed the automatic checks.";
        } else if (!valid.get(0).agreesWith(valid.get(1))) {
            status = Status.READINGS_DIFFER;
            message = "The two readings gave different answers.";
        } else {
            label = valid.getFirst().label();
            status = label == null ? Status.REPEATS_EXISTING : Status.SUGGESTED;
        }
        return new SuggestionResult(job, status, label, message, model, Prompts.VERSION, List.copyOf(readings));
    }
}
