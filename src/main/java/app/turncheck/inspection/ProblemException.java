package app.turncheck.inspection;

import java.util.List;

/** Something the person using the app can fix. The message is shown to them as it is. */
public class ProblemException extends RuntimeException {

    public enum Kind { INVALID, NOT_FOUND, CONFLICT }

    private final Kind kind;
    private final List<String> details;

    public ProblemException(String message) {
        this(Kind.INVALID, message, List.of());
    }

    public ProblemException(Kind kind, String message, List<String> details) {
        super(message);
        this.kind = kind;
        this.details = List.copyOf(details);
    }

    public static ProblemException notFound(String message) {
        return new ProblemException(Kind.NOT_FOUND, message, List.of());
    }

    public static ProblemException conflict(String message) {
        return new ProblemException(Kind.CONFLICT, message, List.of());
    }

    public Kind kind() {
        return kind;
    }

    public List<String> details() {
        return details;
    }
}
