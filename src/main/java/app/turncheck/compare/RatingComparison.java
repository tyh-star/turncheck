package app.turncheck.compare;

/**
 * Compares two ratings on the workbook's scale: 5 excellent, 4 good, 3 fair, 2 poor, 1 unsafe.
 * This is plain code on purpose. AI is never involved in deciding whether an item changed.
 */
public final class RatingComparison {

    public static final int UNSAFE = 1;
    public static final int LOWEST = 1;
    public static final int HIGHEST = 5;

    private RatingComparison() {
    }

    public static Outcome compare(Integer moveIn, Integer moveOut) {
        requireOnScale(moveIn);
        requireOnScale(moveOut);
        if (moveIn == null || moveOut == null) {
            return Outcome.CANNOT_COMPARE;
        }
        if (moveOut < moveIn) {
            return Outcome.WORSE;
        }
        return moveOut > moveIn ? Outcome.BETTER : Outcome.SAME;
    }

    public static boolean isUnsafe(Integer rating) {
        return rating != null && rating == UNSAFE;
    }

    public static void requireOnScale(Integer rating) {
        if (rating != null && (rating < LOWEST || rating > HIGHEST)) {
            throw new IllegalArgumentException("A rating must be a whole number from 1 to 5, not " + rating + ".");
        }
    }

    public static String meaning(int rating) {
        return switch (rating) {
            case 5 -> "excellent";
            case 4 -> "good";
            case 3 -> "fair";
            case 2 -> "poor";
            case 1 -> "unsafe";
            default -> throw new IllegalArgumentException("A rating must be from 1 to 5, not " + rating + ".");
        };
    }
}
