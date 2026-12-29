package app.turncheck.ai;

import java.util.List;

/**
 * One of the two independent readings of an item, with every answer that was given on the way.
 *
 * @param number  1 or 2
 * @param label   null unless status is LABEL
 * @param message plain explanation when the reading gave no usable answer
 */
public record Reading(int number, Status status, Label label, String reason, List<String> quotes, String message,
                      String model, List<Attempt> attempts) {

    public enum Status {
        /** A label that passed every check. For COMPARE_NOTES this also means there is a new issue. */
        LABEL,
        /** COMPARE_NOTES only: the move-out note repeats a condition recorded at move-in. */
        NOTHING_NEW,
        /** Both answers broke a check. */
        REJECTED,
        /** The service failed, so this reading never happened. It says nothing about the item. */
        FAILED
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

    /** True when this reading has an answer that passed every check. */
    public boolean valid() {
        return status == Status.LABEL || status == Status.NOTHING_NEW;
    }

    boolean agreesWith(Reading other) {
        return valid() && status == other.status && label == other.label;
    }
}
