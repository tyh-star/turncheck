package app.turncheck.inspection;

import app.turncheck.ai.SuggestionService;
import app.turncheck.inspection.InspectionService.Pending;
import jakarta.annotation.PreDestroy;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Component;

import java.util.List;
import java.util.Set;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/** Asks for suggestions in the background, a few at a time, so the review screen stays usable. */
@Component
public class SuggestionRunner {

    private static final Logger log = LoggerFactory.getLogger(SuggestionRunner.class);

    private final InspectionService inspection;
    private final SuggestionService suggestions;
    private final SuggestionProgress progress;
    private final Set<Long> inFlight = ConcurrentHashMap.newKeySet();
    private final ExecutorService workers = Executors.newFixedThreadPool(4,
            Thread.ofPlatform().name("suggestion-", 1).daemon().factory());

    SuggestionRunner(InspectionService inspection, SuggestionService suggestions, SuggestionProgress progress) {
        this.inspection = inspection;
        this.suggestions = suggestions;
        this.progress = progress;
    }

    /** Starts every item that still needs a suggestion. */
    public void startAll() {
        start(inspection.pending());
    }

    /** Asks again for one item, replacing its current suggestion. */
    public void startOne(long itemId) {
        start(List.of(inspection.pendingItem(itemId)));
    }

    private void start(List<Pending> items) {
        if (!suggestions.available()) {
            throw ProblemException.conflict("AI suggestions are unavailable because no API key is set.");
        }
        List<Pending> fresh = items.stream().filter(p -> inFlight.add(p.itemId())).toList();
        progress.add(fresh.size());
        fresh.forEach(p -> workers.submit(() -> run(p)));
    }

    private void run(Pending pending) {
        try {
            inspection.saveSuggestion(pending, suggestions.suggest(pending.facts()));
        } catch (RuntimeException e) {
            log.error("The suggestion for \"{}\" could not be made or saved", pending.name(), e);
        } finally {
            inFlight.remove(pending.itemId());
            progress.finishOne();
        }
    }

    @PreDestroy
    void stop() {
        workers.shutdownNow();
    }
}
