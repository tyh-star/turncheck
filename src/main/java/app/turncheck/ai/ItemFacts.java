package app.turncheck.ai;

import app.turncheck.compare.Outcome;
import app.turncheck.compare.RatingComparison;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.util.HexFormat;
import java.util.Optional;

/**
 * Everything the AI is told about one item, and nothing else. An evaluation runner can build these
 * without a database.
 */
public record ItemFacts(
        String room,
        String item,
        String ageAtMoveIn,
        Integer moveInRating,
        String moveInNote,
        Integer moveOutRating,
        String moveOutNote) {

    public ItemFacts {
        room = clean(room);
        item = clean(item);
        ageAtMoveIn = clean(ageAtMoveIn);
        moveInNote = clean(moveInNote);
        moveOutNote = clean(moveOutNote);
    }

    /** Which AI job applies, if any. The rating comparison is done by code. */
    public Optional<Job> job() {
        Outcome outcome = RatingComparison.compare(moveInRating, moveOutRating);
        if (outcome == Outcome.WORSE) {
            return Optional.of(Job.LABEL_WORSE_ITEM);
        }
        if (outcome == Outcome.SAME && !moveOutNote.isEmpty()) {
            return Optional.of(Job.COMPARE_NOTES);
        }
        return Optional.empty();
    }

    /** Identifies this exact set of facts, so a suggestion made for older facts is never shown. */
    public String fingerprint() {
        String joined = String.join("\u001f", room, item, ageAtMoveIn, String.valueOf(moveInRating), moveInNote,
                String.valueOf(moveOutRating), moveOutNote);
        try {
            byte[] hash = MessageDigest.getInstance("SHA-256").digest(joined.getBytes(StandardCharsets.UTF_8));
            return HexFormat.of().formatHex(hash);
        } catch (NoSuchAlgorithmException e) {
            throw new IllegalStateException(e);
        }
    }

    private static String clean(String value) {
        return value == null ? "" : value.strip();
    }
}
