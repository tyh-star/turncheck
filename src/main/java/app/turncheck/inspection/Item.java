package app.turncheck.inspection;

import app.turncheck.ai.ItemFacts;
import app.turncheck.ai.Job;
import app.turncheck.compare.Outcome;
import app.turncheck.compare.RatingComparison;

import java.time.OffsetDateTime;
import java.util.Optional;

public record Item(long id, int number, String room, int roomOrder, String name, String age,
                   Integer inRating, String inNote,
                   EntryStatus outStatus, Integer outRating, String outNote, OffsetDateTime outSavedAt,
                   boolean addedByHand, boolean outNoteFromPhotoCheck) {

    public enum EntryStatus { NOT_ENTERED, RECORDED, COULD_NOT_CHECK }

    public boolean entered() {
        return outStatus != EntryStatus.NOT_ENTERED;
    }

    /** Empty until the move-out entry is finished. */
    public Optional<Outcome> outcome() {
        return entered() ? Optional.of(RatingComparison.compare(inRating, outRating)) : Optional.empty();
    }

    public ItemFacts facts() {
        return new ItemFacts(room, name, age, inRating, inNote, outRating, outNote);
    }

    /** The AI job for this item, if it needs one. The same items need a person's decision. */
    public Optional<Job> job() {
        return entered() ? facts().job() : Optional.empty();
    }

    public boolean needsDecision() {
        return job().isPresent();
    }

    public boolean unsafe() {
        return RatingComparison.isUnsafe(outRating);
    }
}
