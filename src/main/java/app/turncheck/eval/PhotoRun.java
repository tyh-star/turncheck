package app.turncheck.eval;

import app.turncheck.ai.Reading.Attempt;
import app.turncheck.ai.Reading.AttemptOutcome;
import app.turncheck.ai.SuggestionChecks.Failure;
import app.turncheck.ai.photo.Box;
import app.turncheck.ai.photo.PhotoCheckService;
import app.turncheck.ai.photo.PhotoFacts;
import app.turncheck.ai.photo.PhotoFile;
import app.turncheck.ai.photo.PhotoReading;
import app.turncheck.ai.photo.PhotoResult;
import app.turncheck.inspection.PhotoStore;
import app.turncheck.inspection.ProblemException;
import com.fasterxml.jackson.annotation.JsonPropertyOrder;
import tools.jackson.databind.json.JsonMapper;

import java.io.IOException;
import java.io.PrintStream;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.OffsetDateTime;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.TreeMap;
import java.util.concurrent.ExecutionException;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import java.util.stream.Stream;

/**
 * Runs the photo check once on every photo P01.jpg, P02.jpg and so on in a folder. The AI gets nothing but the photo:
 * no file name, item, note or move-in photo.
 *
 * <p>The predictions are saved after every photo. Starting again continues the run. It asks again only for photos
 * where the service gave no answer at all, never for an answer that was rejected.
 */
class PhotoRun {

    static final String PREDICTIONS = "photo-predictions.json";
    static final String ABOUT = "photo-predictions.meta.json";
    private static final Pattern NAME = Pattern.compile("(P\\d+)\\.jpe?g", Pattern.CASE_INSENSITIVE);
    private static final JsonMapper JSON = JsonMapper.builder().build();

    /** What produced the predictions. Written beside them. */
    @JsonPropertyOrder({"model", "effort", "prompt_version", "started", "commit", "photo_sha256"})
    record About(String model, String effort, String prompt_version, String started, String commit,
                 Map<String, String> photo_sha256) {

        boolean sameRunAs(About other) {
            return model.equals(other.model) && effort.equals(other.effort) && prompt_version.equals(other.prompt_version)
                    && commit.equals(other.commit) && photo_sha256.equals(other.photo_sha256);
        }
    }

    @JsonPropertyOrder({"id", "status", "findings", "rejected_attempts"})
    record PhotoPrediction(String id, String status, List<Found> findings, List<Rejected> rejected_attempts) {

        static PhotoPrediction of(String id, PhotoResult result) {
            return new PhotoPrediction(id, result.status() == PhotoResult.Status.FAILED ? "failed" : "ok",
                    result.findings().stream().map(m -> new Found(m.finding().box(), m.finding().seen(), m.finding().check(),
                            m.readings())).toList(),
                    result.readings().stream().flatMap(r -> r.attempts().stream()
                            .filter(a -> a.outcome() != AttemptOutcome.PASSED).map(a -> Rejected.of(r, a))).toList());
        }

        /** Neither reading got an answer from the service, so nothing is known about this photo yet. */
        boolean neverAnswered() {
            return status.equals("failed") && rejected_attempts.stream().allMatch(a -> a.raw_output() == null);
        }
    }

    @JsonPropertyOrder({"box", "seen", "check", "readings"})
    record Found(Box box, String seen, String check, int readings) {
    }

    /** @param raw_output exactly what the model returned, or null when the request failed */
    @JsonPropertyOrder({"reading", "attempt", "check", "raw_output"})
    record Rejected(int reading, int attempt, List<String> check, String raw_output) {

        static Rejected of(PhotoReading reading, Attempt attempt) {
            return new Rejected(reading.number(), attempt.number(), attempt.failures().stream().map(Failure::detail).toList(),
                    attempt.outcome() == AttemptOutcome.CALL_FAILED ? null : attempt.rawOutput());
        }
    }

    private final PhotoCheckService checks;
    private final String effort;
    private final String commit;
    private final int workers;
    private final PrintStream out;

    PhotoRun(PhotoCheckService checks, String effort, String commit, int workers, PrintStream out) {
        this.checks = checks;
        this.effort = effort;
        this.commit = commit;
        this.workers = workers;
        this.out = out;
    }

    void run(Path photoFolder, Path folder) throws IOException {
        Map<String, Path> files = photosIn(photoFolder);
        if (!checks.available()) {
            throw new EvaluationException("ANTHROPIC_API_KEY is not set.");
        }
        Map<String, PhotoFile> photos = new TreeMap<>();
        Map<String, String> hashes = new TreeMap<>();
        for (var file : files.entrySet()) {
            byte[] bytes = Files.readAllBytes(file.getValue());
            hashes.put(file.getKey(), EvaluationRun.sha256(bytes));
            try {
                photos.put(file.getKey(), PhotoStore.clean(bytes));
            } catch (ProblemException e) {
                throw new EvaluationException(file.getValue().getFileName() + ": " + e.getMessage() + " Nothing was sent.");
            }
        }
        About about = new About(checks.modelId(), effort, checks.promptVersion(),
                OffsetDateTime.now().truncatedTo(ChronoUnit.SECONDS).toString(), commit, hashes);
        Files.createDirectories(folder);
        Map<String, PhotoPrediction> done = continued(folder, about);
        List<String> open = photos.keySet().stream().filter(id -> !done.containsKey(id) || done.get(id).neverAnswered()).toList();
        if (open.isEmpty()) {
            out.println("Every photo already has a result in " + folder.resolve(PREDICTIONS) + ". Nothing was sent.");
            return;
        }
        out.println("Model " + about.model() + ", photo prompts " + about.prompt_version() + ", commit " + about.commit());
        askAll(open, photos, folder.resolve(PREDICTIONS), done);

        long unanswered = done.values().stream().filter(PhotoPrediction::neverAnswered).count();
        if (unanswered > 0) {
            throw new EvaluationException("The service gave no answer for " + unanswered + " of " + photos.size()
                    + " photos. Every other result is saved. Start the same command again to ask only for these.");
        }
        out.println("Wrote " + done.size() + " records to " + folder.resolve(PREDICTIONS));
    }

    private void askAll(List<String> open, Map<String, PhotoFile> photos, Path file, Map<String, PhotoPrediction> done)
            throws IOException {
        List<Future<Void>> running = new ArrayList<>();
        try (ExecutorService pool = Executors.newFixedThreadPool(workers)) {
            for (String id : open) {
                running.add(pool.submit(() -> {
                    long start = System.nanoTime();
                    PhotoResult result = checks.check(new PhotoFacts("", "", "", "", List.of(), List.of(photos.get(id))));
                    synchronized (done) {
                        done.put(id, PhotoPrediction.of(id, result));
                        EvaluationRun.write(file, done.values());
                        out.printf("%s: %s, %d found, %.1f s (%d of %d)%n", id, done.get(id).status(), result.findings().size(),
                                (System.nanoTime() - start) / 1e9, done.size(), photos.size());
                    }
                    return null;
                }));
            }
            for (Future<Void> each : running) {
                each.get();
            }
        } catch (ExecutionException e) {
            if (e.getCause() instanceof IOException notSaved) {
                throw notSaved;
            }
            throw new IllegalStateException(e.getCause());
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
            throw new EvaluationException("The run was interrupted.");
        }
    }

    private Map<String, Path> photosIn(Path folder) throws IOException {
        if (!Files.isDirectory(folder)) {
            throw new EvaluationException("There is no folder " + folder + ".");
        }
        Map<String, Path> photos = new TreeMap<>();
        List<String> ignored = new ArrayList<>();
        try (Stream<Path> files = Files.list(folder)) {
            for (Path file : files.sorted().toList()) {
                Matcher name = NAME.matcher(file.getFileName().toString());
                if (!name.matches() || !Files.isRegularFile(file)) {
                    ignored.add(file.getFileName().toString());
                } else if (photos.put(name.group(1).toUpperCase(Locale.ROOT), file) != null) {
                    throw new EvaluationException("There are two photos named " + name.group(1) + ".");
                }
            }
        }
        if (!ignored.isEmpty()) {
            out.println("Not used and not sent: " + String.join(", ", ignored));
        }
        if (photos.isEmpty()) {
            throw new EvaluationException("There is no photo named P01.jpg, P02.jpg and so on in " + folder + ".");
        }
        return photos;
    }

    private Map<String, PhotoPrediction> continued(Path folder, About about) throws IOException {
        Map<String, PhotoPrediction> done = new TreeMap<>();
        Path aboutFile = folder.resolve(ABOUT);
        Path predictions = folder.resolve(PREDICTIONS);
        if (!Files.exists(aboutFile) && !Files.exists(predictions)) {
            EvaluationRun.write(aboutFile, about);
            return done;
        }
        if (!Files.exists(aboutFile) || !JSON.readValue(aboutFile.toFile(), About.class).sameRunAs(about)) {
            throw new EvaluationException("The results in " + folder + " belong to a run with other photos, prompts, model or code. "
                    + "Move them away to start a new run.");
        }
        if (Files.exists(predictions)) {
            for (PhotoPrediction p : JSON.readValue(predictions.toFile(), PhotoPrediction[].class)) {
                done.put(p.id(), p);
            }
        }
        out.println("Continuing: " + done.size() + " of " + about.photo_sha256().size() + " photos already have a result.");
        return done;
    }
}
