package app.turncheck.eval;

import app.turncheck.ai.SuggestionResult;
import app.turncheck.ai.SuggestionService;
import com.fasterxml.jackson.annotation.JsonPropertyOrder;
import tools.jackson.databind.SerializationFeature;
import tools.jackson.databind.json.JsonMapper;

import java.io.IOException;
import java.io.PrintStream;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.StandardCopyOption;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.time.OffsetDateTime;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.HexFormat;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.concurrent.ExecutionException;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.atomic.AtomicBoolean;

/**
 * Sends every case through the same {@link SuggestionService} as the app and writes predictions_ai.json.
 *
 * <p>A service failure stops the run and leaves no predictions file. The cases already answered are kept in
 * a separate file, so starting again continues the run and no answered case is asked again.
 */
class EvaluationRun {

    static final String PREDICTIONS = "predictions_ai.json";
    static final String ABOUT = "predictions_ai.meta.json";
    static final String UNFINISHED = "predictions_ai.unfinished.json";
    private static final JsonMapper JSON = JsonMapper.builder().enable(SerializationFeature.INDENT_OUTPUT).build();

    /** What produced the predictions. Written beside them. */
    @JsonPropertyOrder({"model", "effort", "prompt_version", "date", "commit", "cases_file", "cases_sha256", "cases"})
    record About(String model, String effort, String prompt_version, String date, String commit, String cases_file,
                 String cases_sha256, int cases) {

        boolean sameRunAs(About other) {
            return model.equals(other.model) && effort.equals(other.effort) && prompt_version.equals(other.prompt_version)
                    && cases_sha256.equals(other.cases_sha256) && commit.equals(other.commit);
        }
    }

    record Unfinished(About about, List<Prediction> answered) {
    }

    private final SuggestionService suggestions;
    private final String effort;
    private final String commit;
    private final int workers;
    private final PrintStream out;

    EvaluationRun(SuggestionService suggestions, String effort, String commit, int workers, PrintStream out) {
        this.suggestions = suggestions;
        this.effort = effort;
        this.commit = commit;
        this.workers = workers;
        this.out = out;
    }

    void run(Path file, Path folder) throws IOException {
        CaseFile input = CaseFile.read(file);
        if (!input.ignoredColumns().isEmpty()) {
            out.println("Columns that are not used or sent: " + String.join(", ", input.ignoredColumns()));
        }
        if (!suggestions.available()) {
            throw new EvaluationException("ANTHROPIC_API_KEY is not set.");
        }
        About about = new About(suggestions.modelId(), effort, suggestions.promptVersion(),
                OffsetDateTime.now().truncatedTo(ChronoUnit.SECONDS).toString(), commit, file.getFileName().toString(),
                sha256(Files.readAllBytes(file)), input.cases().size());
        Files.createDirectories(folder);
        if (Files.exists(folder.resolve(PREDICTIONS))) {
            throw new EvaluationException(folder.resolve(PREDICTIONS) + " already exists. Move it away before a new run, "
                    + "so that no result is replaced by accident.");
        }

        Map<String, Prediction> answered = continued(folder.resolve(UNFINISHED), about);
        out.println("Model " + about.model() + ", prompts " + about.prompt_version() + ", commit " + about.commit());
        List<CaseFile.Case> open = input.cases().stream().filter(c -> !answered.containsKey(c.id())).toList();
        String failure = ask(open, answered);

        List<Prediction> inOrder = input.cases().stream().map(c -> answered.get(c.id())).filter(Objects::nonNull).toList();
        if (failure != null) {
            write(folder.resolve(UNFINISHED), new Unfinished(about, inOrder));
            throw new EvaluationException("The run stopped: " + failure + "\nNo predictions file was written. "
                    + inOrder.size() + " of " + input.cases().size()
                    + " cases are answered and kept. Start the same command again to continue with the rest.");
        }
        write(folder.resolve(ABOUT), about);
        write(folder.resolve(PREDICTIONS), inOrder);
        Files.deleteIfExists(folder.resolve(UNFINISHED));
        out.println("Wrote " + inOrder.size() + " records to " + folder.resolve(PREDICTIONS));
    }

    /** Fills in the answers. Returns what went wrong, or null when every case has one. */
    private String ask(List<CaseFile.Case> cases, Map<String, Prediction> answered) {
        List<Future<SuggestionResult>> results = new ArrayList<>();
        AtomicBoolean stopped = new AtomicBoolean();
        String failure = null;
        try (ExecutorService pool = Executors.newFixedThreadPool(workers)) {
            for (CaseFile.Case item : cases) {
                results.add(pool.submit(() -> {
                    if (stopped.get()) {
                        return null;
                    }
                    // The app doesn't ask about an unchanged item without a note, so neither does the evaluation.
                    SuggestionResult result = item.facts().job().isPresent() ? suggestions.suggest(item.facts()) : null;
                    if (result != null && result.status() == SuggestionResult.Status.READING_FAILED) {
                        stopped.set(true);
                    }
                    return result;
                }));
            }
            for (int i = 0; i < cases.size(); i++) {
                CaseFile.Case item = cases.get(i);
                SuggestionResult result = results.get(i).get();
                if (result == null) {
                    if (item.facts().job().isEmpty()) {
                        answered.put(item.id(), Prediction.notAsked(item));
                    }
                } else if (result.status() == SuggestionResult.Status.READING_FAILED) {
                    failure = failure != null ? failure : "case " + item.id() + ". " + result.message();
                } else {
                    answered.put(item.id(), Prediction.of(item, result));
                }
            }
        } catch (ExecutionException e) {
            throw new IllegalStateException(e.getCause());
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
            throw new EvaluationException("The run was interrupted.");
        }
        return failure;
    }

    private Map<String, Prediction> continued(Path file, About about) {
        Map<String, Prediction> answered = new LinkedHashMap<>();
        if (Files.exists(file)) {
            Unfinished before = JSON.readValue(file.toFile(), Unfinished.class);
            if (!before.about().sameRunAs(about)) {
                throw new EvaluationException(file + " belongs to a run with other cases, prompts, model or code. "
                        + "Move it away to start a new run.");
            }
            before.answered().forEach(p -> answered.put(p.id(), p));
            out.println("Continuing: " + answered.size() + " of " + about.cases() + " cases are already answered.");
        }
        return answered;
    }

    private static void write(Path file, Object value) throws IOException {
        Path draft = file.resolveSibling(file.getFileName() + ".tmp");
        Files.writeString(draft, JSON.writeValueAsString(value) + "\n");
        Files.move(draft, file, StandardCopyOption.REPLACE_EXISTING);
    }

    private static String sha256(byte[] bytes) {
        try {
            return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(bytes));
        } catch (NoSuchAlgorithmException e) {
            throw new IllegalStateException(e);
        }
    }
}
