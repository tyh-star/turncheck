package app.turncheck.ai;

import java.util.List;

/**
 * What came out of the AI step for one item, including everything that was rejected on the way.
 *
 * @param label   null unless status is SUGGESTED
 * @param message plain explanation when there is no suggestion
 */
public record SuggestionResult(
        Job job,
        Status status,
        Label label,
        String reason,
        List<String> quotes,
        String message,
        String model,
        List<Attempt> attempts) {

    public enum Status {
        /** A label that passed every check. For COMPARE_NOTES this also means "same rating, new issue". */
        SUGGESTED,
        /** COMPARE_NOTES only: the move-out note repeats a condition recorded at move-in. */
        REPEATS_EXISTING,
        /** Nothing passed the checks, or there was nothing to check. A person has to judge. */
        NO_SUGGESTION
    }

    public enum AttemptOutcome {
        PASSED,
        /** The answer broke at least one check. */
        REJECTED,
        /** The request failed, so there was no answer to check. */
        CALL_FAILED
    }

    public record Attempt(int number, AttemptOutcome outcome, String rawOutput, String stopReason, String model,
                          List<SuggestionChecks.Failure> failures) {
    }
}
