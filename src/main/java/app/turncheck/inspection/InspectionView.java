package app.turncheck.inspection;

import app.turncheck.ai.Job;
import app.turncheck.ai.Label;
import app.turncheck.ai.Reading;
import app.turncheck.ai.Reading.AttemptOutcome;
import app.turncheck.ai.SuggestionChecks.Failure;
import app.turncheck.ai.SuggestionResult.Status;
import app.turncheck.compare.Outcome;

import java.time.LocalDate;
import java.time.OffsetDateTime;
import java.util.List;

/** Everything the screens need, in one answer. */
public record InspectionView(boolean loaded, String property, LocalDate moveInDate, LocalDate moveOutDate,
                             String sourceFile, OffsetDateTime finalizedAt, AiStatus ai, Counts counts,
                             List<Room> rooms, List<String> blockers) {

    public record AiStatus(boolean available, String model, boolean running, int done, int total, int waiting) {
    }

    public record Counts(int items, int entered, int worse, int same, int better, int cannotCompare,
                         int needDecision, int decided) {
    }

    public record Room(String name, List<ItemView> items) {
    }

    /** @param standIn one of the demo photos, which show another apartment */
    public record Photo(String id, int width, int height, boolean standIn) {
    }

    public record ItemView(long id, int number, String room, String name, String age, boolean addedByHand,
                           Integer inRating, String inNote, List<Photo> inPhotos,
                           Item.EntryStatus outStatus, Integer outRating, String outNote, List<Photo> outPhotos,
                           OffsetDateTime outSavedAt,
                           Outcome outcome, boolean unsafe, Job job, boolean needsDecision,
                           Suggestion suggestion, Decision decision) {
    }

    /** @param label the label both readings gave, or null when there is nothing to suggest */
    public record Suggestion(long id, Status status, Label label, String message, String model,
                             OffsetDateTime createdAt, List<ReadingView> readings) {
    }

    public record ReadingView(int number, Reading.Status status, Label label, String reason, List<String> quotes,
                              String message, int rejectedAnswers) {
    }

    public record Decision(FinalLabel finalLabel, Label aiLabel, Status aiStatus, String note, OffsetDateTime decidedAt) {
    }

    /** One line of the check log. */
    public record LoggedAttempt(long id, int itemNumber, String room, String item, Job job, int reading,
                                int number,
                                AttemptOutcome outcome, String rawOutput, String stopReason, String model,
                                List<Failure> failures, OffsetDateTime createdAt, boolean current) {
    }
}
