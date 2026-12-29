package app.turncheck.inspection;

import app.turncheck.ai.photo.PhotoCheckService;
import app.turncheck.ai.photo.PhotoResult;
import app.turncheck.inspection.InspectionService.PendingPhotos;
import jakarta.annotation.PreDestroy;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Component;

import java.util.List;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/** Checks photos in the background. Nothing is sent before somebody presses a button. */
@Component
public class PhotoCheckRunner {

    private static final Logger log = LoggerFactory.getLogger(PhotoCheckRunner.class);

    private final InspectionService inspection;
    private final PhotoCheckService checks;
    private final PhotoCheckProgress progress;
    private final ExecutorService workers = Executors.newFixedThreadPool(4,
            Thread.ofPlatform().name("photo-check-", 1).daemon().factory());

    PhotoCheckRunner(InspectionService inspection, PhotoCheckService checks, PhotoCheckProgress progress) {
        this.inspection = inspection;
        this.checks = checks;
        this.progress = progress;
    }

    /** Checks every item that has a move-out photo and no result yet. */
    public void startAll() {
        start(inspection.photosNotChecked());
    }

    /** Checks one item, replacing its current result. */
    public void startOne(long itemId) {
        inspection.pendingPhotos(itemId);
        start(List.of(itemId));
    }

    private void start(List<Long> items) {
        if (!checks.available()) {
            throw ProblemException.conflict("The photo check is unavailable because no API key is set.");
        }
        items.stream().filter(progress::start).toList().forEach(id -> workers.submit(() -> run(id)));
    }

    private void run(long itemId) {
        try {
            PendingPhotos pending = inspection.pendingPhotos(itemId);
            PhotoResult result;
            try {
                result = checks.check(pending.facts());
            } catch (RuntimeException e) {
                log.error("The photo check for \"{}\" stopped", pending.facts().item(), e);
                result = PhotoResult.failed("The check stopped because of an error in TurnCheck.", checks.modelId());
            }
            inspection.savePhotoCheck(pending, result);
        } catch (RuntimeException e) {
            log.error("The photo check for item id {} could not be made or saved", itemId, e);
        } finally {
            progress.finish(itemId);
        }
    }

    @PreDestroy
    void stop() {
        workers.shutdownNow();
    }
}
