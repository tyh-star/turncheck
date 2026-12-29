package app.turncheck.ai;

public enum Job {
    /** The rating went down: suggest one label. */
    LABEL_WORSE_ITEM,
    /** The rating is the same and there is a move-out note: does the note describe something new? */
    COMPARE_NOTES
}
