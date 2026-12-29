package app.turncheck.compare;

/** What changed between the two ratings of one item. */
public enum Outcome {
    WORSE,
    SAME,
    BETTER,
    /** At least one rating is missing. Nothing is guessed. */
    CANNOT_COMPARE
}
