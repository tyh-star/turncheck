package app.turncheck.inspection;

import app.turncheck.ai.ItemFacts;
import app.turncheck.ai.SuggestionResult;
import app.turncheck.ai.SuggestionService;
import app.turncheck.ai.photo.PhotoFacts;
import app.turncheck.ai.photo.PhotoFile;
import app.turncheck.ai.photo.PhotoResult;
import app.turncheck.compare.Outcome;
import app.turncheck.compare.RatingComparison;
import app.turncheck.inspection.InspectionStore.Phase;
import app.turncheck.inspection.InspectionView.AiStatus;
import app.turncheck.inspection.InspectionView.Counts;
import app.turncheck.inspection.InspectionView.Decision;
import app.turncheck.inspection.InspectionView.FindingState;
import app.turncheck.inspection.InspectionView.ItemView;
import app.turncheck.inspection.InspectionView.LoggedAttempt;
import app.turncheck.inspection.InspectionView.Photo;
import app.turncheck.inspection.InspectionView.PhotoCheck;
import app.turncheck.inspection.InspectionView.PhotoCheckStatus;
import app.turncheck.inspection.InspectionView.Room;
import app.turncheck.inspection.InspectionView.Suggestion;
import app.turncheck.inspection.Item.EntryStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.support.TransactionTemplate;

import java.time.OffsetDateTime;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.regex.Pattern;
import java.util.Set;
import java.util.function.Supplier;

/** The rules of the inspection itself. One inspection at a time, so changes simply take turns. */
@Service
public class InspectionService {

    private static final int MAX_NOTE = 2000;

    private final InspectionStore store;
    private final PhotoStore photos;
    private final StandInPhotos standIns;
    private final MoveInImporter importer;
    private final SuggestionService suggestions;
    private final SuggestionProgress progress;
    private final PhotoCheckProgress photoProgress;
    private final TransactionTemplate transaction;
    private final Object lock = new Object();

    InspectionService(InspectionStore store, PhotoStore photos, StandInPhotos standIns, MoveInImporter importer,
                      SuggestionService suggestions, SuggestionProgress progress, PhotoCheckProgress photoProgress,
                      TransactionTemplate transaction) {
        this.store = store;
        this.photos = photos;
        this.standIns = standIns;
        this.importer = importer;
        this.suggestions = suggestions;
        this.progress = progress;
        this.photoProgress = photoProgress;
        this.transaction = transaction;
    }

    // ---- 1. move-in record ----

    public InspectionView importMoveIn(java.io.InputStream file, String fileName, boolean replace) {
        MoveInRecord record = importer.read(file);
        return change(() -> {
            if (progress.running() || !photoProgress.open().isEmpty()) {
                throw ProblemException.conflict("The AI is still working on this inspection. Wait until it finishes, then load the file.");
            }
            if (store.header().isPresent() && !replace) {
                throw ProblemException.conflict("An inspection is already loaded. Loading a file replaces it.");
            }
            List<String> oldPhotos = store.photoIds();
            store.replaceAll(record, limit(fileName, 300));
            return oldPhotos;
        }, oldPhotos -> oldPhotos.forEach(photos::delete));
    }

    public InspectionView addItem(String room, String name, String age, Integer rating, String note) {
        String roomName = required(room, "Enter a room.", 200);
        String itemName = required(name, "Enter what to check.", 300);
        requireRating(rating);
        return change(() -> {
            requireOpen();
            List<Item> items = store.items();
            int number = items.stream().mapToInt(Item::number).max().orElse(0) + 1;
            Item sameRoom = items.stream().filter(i -> i.room().equalsIgnoreCase(roomName)).findFirst().orElse(null);
            int order = sameRoom != null ? sameRoom.roomOrder()
                    : items.stream().mapToInt(Item::roomOrder).max().orElse(-1) + 1;
            store.insertItem(number, sameRoom != null ? sameRoom.room() : roomName, order, itemName,
                    text(age, 300), rating, text(note, MAX_NOTE), true);
            return null;
        }, x -> { });
    }

    // ---- photos ----

    public InspectionView addPhoto(long itemId, boolean moveIn, byte[] upload) {
        requireOpen();
        requireItem(itemId);
        PhotoStore.Stored stored = photos.save(upload);
        try {
            return change(() -> {
                requireOpen();
                requireItem(itemId);
                store.insertPhoto(itemId, moveIn ? Phase.MOVE_IN : Phase.MOVE_OUT, stored, standIns.fileOf(upload));
                store.clearPhotoCheck(itemId);
                return null;
            }, x -> { });
        } catch (RuntimeException e) {
            photos.delete(stored.id());
            throw e;
        }
    }

    public InspectionView deletePhoto(String photoId) {
        return change(() -> {
            requireOpen();
            if (!store.photoExists(photoId)) {
                throw ProblemException.notFound("This photo was already removed.");
            }
            store.clearPhotoCheck(store.itemOfPhoto(photoId));
            store.deletePhoto(photoId);
            return photoId;
        }, photos::delete);
    }

    public byte[] photo(String photoId) {
        if (!store.photoExists(photoId)) {
            throw ProblemException.notFound("This photo does not exist.");
        }
        return photos.read(photoId);
    }

    // ---- 2. move-out entry ----

    /** @param addedFindings findings of the photo check whose words the person put into this note */
    public InspectionView saveMoveOut(long itemId, Integer rating, String note, boolean couldNotCheck, List<Long> addedFindings) {
        requireRating(rating);
        if (couldNotCheck && rating != null) {
            throw new ProblemException("Choose a rating or \"Couldn't check\", not both.");
        }
        String cleanNote = text(note, MAX_NOTE);
        EntryStatus status = couldNotCheck ? EntryStatus.COULD_NOT_CHECK
                : rating != null ? EntryStatus.RECORDED : EntryStatus.NOT_ENTERED;
        return change(() -> {
            requireOpen();
            Item before = requireItem(itemId);
            boolean noteChanged = !before.outNote().equals(cleanNote);
            boolean fromPhotoCheck = before.outNoteFromPhotoCheck();
            if (noteChanged) {
                for (long finding : addedFindings) {
                    fromPhotoCheck |= store.settleFinding(itemId, finding, FindingState.ADDED);
                }
                // The findings were made for the old note. They still hold when every word of it is still there.
                if (!onlyAddsWords(before.outNote(), cleanNote)) {
                    store.clearPhotoCheck(itemId);
                }
            }
            store.saveMoveOut(itemId, status, rating, cleanNote, fromPhotoCheck && !cleanNote.isEmpty());
            // A label belongs to the entry it was chosen for. If the entry changes, both must be made again.
            if (before.outStatus() != status || !Objects.equals(before.outRating(), rating) || noteChanged) {
                store.clearSuggestionAndDecision(itemId);
            }
            return null;
        }, x -> { });
    }

    /** Whether the whole old note is still in the new one, word for word. "Dust" is not in "Dusty". */
    static boolean onlyAddsWords(String oldNote, String newNote) {
        return oldNote.isEmpty() || Pattern.compile("(?<!\\S)" + Pattern.quote(oldNote) + "(?=[.,;:!?]*(\\s|\\z))").matcher(newNote).find();
    }

    // ---- 3. suggestions and decisions ----

    record Pending(long itemId, String name, ItemFacts facts) {
    }

    /** A failed reading is no result, so the item is still waiting for one. */
    private static boolean stillWaiting(Suggestion suggestion) {
        return suggestion == null || suggestion.status() == SuggestionResult.Status.READING_FAILED;
    }

    /** Items that have no result from the AI yet. */
    List<Pending> pending() {
        Map<Long, Suggestion> active = store.activeSuggestions();
        return store.items().stream()
                .filter(Item::needsDecision)
                .filter(i -> stillWaiting(active.get(i.id())))
                .map(i -> new Pending(i.id(), i.name(), i.facts())).toList();
    }

    Pending pendingItem(long itemId) {
        requireOpen();
        Item item = requireItem(itemId);
        if (!item.needsDecision()) {
            throw ProblemException.conflict("This item doesn't need a label.");
        }
        return new Pending(item.id(), item.name(), item.facts());
    }

    /** Keeps the result for the log either way, but shows it only if the item hasn't changed meanwhile. */
    void saveSuggestion(Pending pending, SuggestionResult result) {
        synchronized (lock) {
            transaction.executeWithoutResult(tx -> store.item(pending.itemId()).ifPresent(item -> {
                boolean current = item.needsDecision() && item.facts().fingerprint().equals(pending.facts().fingerprint());
                store.insertSuggestion(item.id(), pending.facts().fingerprint(), result, current);
            }));
        }
    }

    // ---- photo checks ----

    /** An item whose photos are to be checked, exactly as they are at that moment. */
    record PendingPhotos(long itemId, PhotoFacts facts, List<String> moveInIds, List<String> moveOutIds) {
    }

    /** Items with a move-out photo and no usable result yet. */
    List<Long> photosNotChecked() {
        requireOpen();
        Map<Long, PhotoCheck> checks = store.activePhotoChecks();
        Map<Long, List<Photo>> photos = store.photos(Phase.MOVE_OUT);
        return store.items().stream().map(Item::id).filter(photos::containsKey)
                .filter(id -> stillUnchecked(checks.get(id))).toList();
    }

    private static boolean stillUnchecked(PhotoCheck check) {
        return check == null || check.status() == PhotoResult.Status.FAILED;
    }

    PendingPhotos pendingPhotos(long itemId) {
        requireOpen();
        Item item = requireItem(itemId);
        List<Photo> moveIn = PhotoFacts.first(store.photos(Phase.MOVE_IN).getOrDefault(itemId, List.of()));
        List<Photo> moveOut = PhotoFacts.first(store.photos(Phase.MOVE_OUT).getOrDefault(itemId, List.of()));
        if (moveOut.isEmpty()) {
            throw ProblemException.conflict("This item has no move-out photo to check.");
        }
        return new PendingPhotos(itemId, new PhotoFacts(item.room(), item.name(), item.inNote(), item.outNote(),
                files(moveIn), files(moveOut)), ids(moveIn), ids(moveOut));
    }

    private List<PhotoFile> files(List<Photo> of) {
        return of.stream().map(p -> new PhotoFile(photos.read(p.id()), p.width(), p.height())).toList();
    }

    private static List<String> ids(List<Photo> of) {
        return of.stream().map(Photo::id).toList();
    }

    /** Keeps the answers for the log either way, but shows the findings only if the note and photos are still the same. */
    void savePhotoCheck(PendingPhotos pending, PhotoResult result) {
        synchronized (lock) {
            transaction.executeWithoutResult(tx -> store.item(pending.itemId()).ifPresent(item -> {
                boolean current = item.outNote().equals(pending.facts().moveOutNote())
                        && ids(PhotoFacts.first(store.photos(Phase.MOVE_IN).getOrDefault(item.id(), List.of()))).equals(pending.moveInIds())
                        && ids(PhotoFacts.first(store.photos(Phase.MOVE_OUT).getOrDefault(item.id(), List.of()))).equals(pending.moveOutIds());
                store.insertPhotoCheck(item.id(), pending.moveOutIds(), result, current);
            }));
        }
    }

    /** "Nothing to add": the person has looked and leaves the note as it is. */
    public InspectionView closeFinding(long itemId, long findingId) {
        return change(() -> {
            requireOpen();
            if (!store.settleFinding(itemId, findingId, FindingState.CLOSED)) {
                throw ProblemException.notFound("This finding is no longer open.");
            }
            return null;
        }, x -> { });
    }

    public InspectionView decide(long itemId, FinalLabel label, String note) {
        if (label == null) {
            throw new ProblemException("Choose a label.");
        }
        return change(() -> {
            requireOpen();
            Item item = requireItem(itemId);
            if (!item.needsDecision()) {
                throw ProblemException.conflict("This item doesn't need a label.");
            }
            if (label == FinalLabel.NO_NEW_ISSUE && item.outcome().orElseThrow() != Outcome.SAME) {
                throw new ProblemException("This item got worse, so it needs one of the three labels.");
            }
            store.insertDecision(itemId, store.activeSuggestions().get(itemId), label, text(note, MAX_NOTE));
            return null;
        }, x -> { });
    }

    public InspectionView undoDecision(long itemId) {
        return change(() -> {
            requireOpen();
            requireItem(itemId);
            store.clearDecision(itemId);
            return null;
        }, x -> { });
    }

    public List<LoggedAttempt> attempts() {
        return store.attempts();
    }

    // ---- 4. report ----

    public InspectionView finalizeReport() {
        return change(() -> {
            requireOpen();
            List<String> blockers = view().blockers();
            if (!blockers.isEmpty()) {
                throw new ProblemException(ProblemException.Kind.CONFLICT, "The report can't be finalized yet.", blockers);
            }
            store.setFinalized(OffsetDateTime.now());
            return null;
        }, x -> { });
    }

    public InspectionView reopen() {
        return change(() -> {
            store.setFinalized(null);
            return null;
        }, x -> { });
    }

    // ---- reading ----

    /**
     * Everything the screens show. It is read under the same lock as every write, because it takes several queries: an
     * answer that is saved between two of them would show up as a suggestion without its readings.
     */
    public InspectionView view() {
        synchronized (lock) {
            return read();
        }
    }

    private InspectionView read() {
        InspectionStore.Header header = store.header().orElse(null);
        List<Item> items = store.items();
        Map<Long, List<Photo>> inPhotos = store.photos(Phase.MOVE_IN);
        Map<Long, List<Photo>> outPhotos = store.photos(Phase.MOVE_OUT);
        Map<Long, Suggestion> suggestion = store.activeSuggestions();
        Map<Long, Decision> decision = store.activeDecisions();
        Map<Long, PhotoCheck> photoChecks = store.activePhotoChecks();
        Set<Long> checking = photoProgress.open();

        Map<String, List<ItemView>> rooms = new LinkedHashMap<>();
        List<ItemView> all = new ArrayList<>();
        for (Item i : items) {
            ItemView view = new ItemView(i.id(), i.number(), i.room(), i.name(), i.age(), i.addedByHand(),
                    i.inRating(), i.inNote(), inPhotos.getOrDefault(i.id(), List.of()),
                    i.outStatus(), i.outRating(), i.outNote(), outPhotos.getOrDefault(i.id(), List.of()), i.outSavedAt(),
                    i.outcome().orElse(null), i.unsafe(), i.job().orElse(null), i.needsDecision(),
                    suggestion.get(i.id()), decision.get(i.id()),
                    checking.contains(i.id()), photoChecks.get(i.id()), i.outNoteFromPhotoCheck());
            rooms.computeIfAbsent(i.room(), r -> new ArrayList<>()).add(view);
            all.add(view);
        }
        int waiting = (int) all.stream().filter(i -> i.needsDecision() && stillWaiting(i.suggestion())).count();
        return new InspectionView(header != null,
                header == null ? null : header.property(),
                header == null ? null : header.moveInDate(),
                header == null ? null : header.moveOutDate(),
                header == null ? null : header.sourceFile(),
                header == null ? null : header.finalizedAt(),
                new AiStatus(suggestions.available(), suggestions.modelId(), progress.running(), progress.done(),
                        progress.total(), waiting),
                photoCheckStatus(all, checking.size()),
                counts(all),
                rooms.entrySet().stream().map(e -> new Room(e.getKey(), e.getValue())).toList(),
                blockers(all));
    }

    private PhotoCheckStatus photoCheckStatus(List<ItemView> items, int running) {
        int total = photoProgress.total();
        return new PhotoCheckStatus(running > 0, total - running, total,
                (int) items.stream().filter(i -> !i.outPhotos().isEmpty() && stillUnchecked(i.photoCheck())).count(),
                (int) items.stream().filter(i -> i.photoCheck() != null).flatMap(i -> i.photoCheck().findings().stream())
                        .filter(f -> f.state() == FindingState.OPEN).count());
    }

    private static Counts counts(List<ItemView> items) {
        return new Counts(items.size(),
                (int) items.stream().filter(i -> i.outStatus() != EntryStatus.NOT_ENTERED).count(),
                count(items, Outcome.WORSE), count(items, Outcome.SAME), count(items, Outcome.BETTER),
                count(items, Outcome.CANNOT_COMPARE),
                (int) items.stream().filter(ItemView::needsDecision).count(),
                (int) items.stream().filter(i -> i.needsDecision() && i.decision() != null).count());
    }

    private static int count(List<ItemView> items, Outcome outcome) {
        return (int) items.stream().filter(i -> i.outcome() == outcome).count();
    }

    private static List<String> blockers(List<ItemView> items) {
        List<String> blockers = new ArrayList<>();
        for (ItemView i : items) {
            String where = i.room() + ", " + i.name() + " (item " + i.number() + "): ";
            if (i.outStatus() == EntryStatus.NOT_ENTERED) {
                blockers.add(where + "no move-out entry yet");
            } else if (i.needsDecision() && i.decision() == null) {
                blockers.add(where + (i.outcome() == Outcome.SAME ? "confirm whether there is a new issue" : "choose a label"));
            }
        }
        return blockers;
    }

    // ---- helpers ----

    private <T> InspectionView change(Supplier<T> work, java.util.function.Consumer<T> afterCommit) {
        synchronized (lock) {
            T result = transaction.execute(tx -> work.get());
            afterCommit.accept(result);
            return view();
        }
    }

    private void requireOpen() {
        InspectionStore.Header header = store.header()
                .orElseThrow(() -> ProblemException.conflict("Load a move-in record first."));
        if (header.finalizedAt() != null) {
            throw ProblemException.conflict("The report is final. Reopen it to make changes.");
        }
    }

    private Item requireItem(long id) {
        return store.item(id).orElseThrow(() -> ProblemException.notFound("This item no longer exists."));
    }

    private static void requireRating(Integer rating) {
        try {
            RatingComparison.requireOnScale(rating);
        } catch (IllegalArgumentException e) {
            throw new ProblemException(e.getMessage());
        }
    }

    private static String required(String value, String message, int max) {
        String clean = text(value, max);
        if (clean.isEmpty()) {
            throw new ProblemException(message);
        }
        return clean;
    }

    private static String text(String value, int max) {
        String clean = value == null ? "" : value.strip();
        if (clean.length() > max) {
            throw new ProblemException("This text is too long. The limit is " + max + " characters.");
        }
        return clean;
    }

    private static String limit(String value, int max) {
        return value == null ? "" : value.substring(0, Math.min(max, value.length()));
    }
}
