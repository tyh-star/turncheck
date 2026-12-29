package app.turncheck.ai;

import java.util.List;

/**
 * The model's answer, read strictly from its JSON but not yet checked.
 *
 * @param finding only used when comparing notes: "new_issue" or "repeats_existing"
 */
public record ModelAnswer(String label, String finding, String reason, List<String> quotes) {

    public static final String NEW_ISSUE = "new_issue";
    public static final String REPEATS_EXISTING = "repeats_existing";
    public static final String NO_LABEL = "none";
}
