package app.turncheck.inspection;

import app.turncheck.ai.Job;
import app.turncheck.ai.Label;
import app.turncheck.ai.Reading;
import app.turncheck.ai.Reading.AttemptOutcome;
import app.turncheck.ai.SuggestionChecks.Failure;
import app.turncheck.ai.SuggestionResult.Status;
import app.turncheck.ai.photo.Box;
import app.turncheck.ai.photo.PhotoResult;
import app.turncheck.ai.photo.View;
import app.turncheck.compare.Outcome;

import java.time.LocalDate;
import java.time.OffsetDateTime;
import java.util.List;

/** Everything the screens need, in one answer. */
public record InspectionView(boolean loaded, String property, LocalDate moveInDate, LocalDate moveOutDate,
                             String sourceFile, OffsetDateTime finalizedAt, AiStatus ai, PhotoCheckStatus photoChecks, Counts counts,
                             List<Room> rooms, List<String> blockers) {

    public record AiStatus(boolean available, String model, boolean running, int done, int total, int waiting) {
    }

    /**
     * @param waiting      items with a move-out photo and no result yet
     * @param openFindings findings that nobody has added or closed
     */
    public record PhotoCheckStatus(boolean running, int done, int total, int waiting, int openFindings) {
    }

    public record Counts(int items, int entered, int worse, int same, int better, int cannotCompare,
                         int needDecision, int decided) {
    }

    public record Room(String name, List<ItemView> items) {
    }

    /** @param standIn who took it, for a demo photo that stands in for this apartment. Null for every other photo. */
    public record Photo(String id, int width, int height, StandInPhotos.Credit standIn) {
    }

    public record ItemView(long id, int number, String room, String name, String age, boolean addedByHand,
                           Integer inRating, String inNote, List<Photo> inPhotos,
                           Item.EntryStatus outStatus, Integer outRating, String outNote, List<Photo> outPhotos,
                           OffsetDateTime outSavedAt,
                           Outcome outcome, boolean unsafe, Job job, boolean needsDecision,
                           Suggestion suggestion, Decision decision,
                           boolean checkingPhotos, PhotoCheck photoCheck, boolean outNoteFromPhotoCheck) {
    }

    /**
     * @param view    null when the two readings disagree about it, or when there is no usable reading
     * @param message why a reading is missing
     */
    public record PhotoCheck(PhotoResult.Status status, View view, String message, OffsetDateTime createdAt,
                             List<PhotoFinding> findings) {
    }

    /** @param readings how many of the two readings saw it */
    public record PhotoFinding(long id, int number, String photoId, Box box, String seen, String check,
                               String noteQuote, int readings, FindingState state) {
    }

    public enum FindingState { OPEN, ADDED, CLOSED }

    /** @param label the label both readings gave, or null when there is nothing to suggest */
    public record Suggestion(long id, Status status, Label label, String message, String model,
                             OffsetDateTime createdAt, List<ReadingView> readings) {
    }

    public record ReadingView(int number, Reading.Status status, Label label, String reason, List<String> quotes,
                              String message, int rejectedAnswers) {
    }

    public record Decision(FinalLabel finalLabel, Label aiLabel, Status aiStatus, String note, OffsetDateTime decidedAt) {
    }

    public enum LoggedTask { LABEL, PHOTO_CHECK }

    /** One line of the check log. */
    public record LoggedAttempt(LoggedTask task, long id, int itemNumber, String room, String item, int reading,
                                int number,
                                AttemptOutcome outcome, String rawOutput, String stopReason, String model,
                                List<Failure> failures, OffsetDateTime createdAt, boolean current) {
    }
}
