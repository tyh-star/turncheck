package app.turncheck.web;

import app.turncheck.inspection.ProblemException;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RestController;
import tools.jackson.core.JacksonException;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

import java.nio.file.Files;
import java.nio.file.Path;

/** Passes on evals/results.json as it is on disk at this moment. Nothing about an evaluation is kept in the code. */
@RestController
class EvaluationController {

    private static final JsonMapper JSON = JsonMapper.builder().build();
    private final Path file;

    /** @param results null when no evaluation has been run */
    record Evaluation(JsonNode results) {
    }

    EvaluationController(@Value("${turncheck.evals-dir}") Path folder) {
        this.file = folder.resolve("results.json");
    }

    @GetMapping("/api/evaluation")
    Evaluation evaluation() {
        if (!Files.exists(file)) {
            return new Evaluation(null);
        }
        try {
            JsonNode results = JSON.readTree(file.toFile());
            if (!results.isObject()) {
                throw ProblemException.conflict("evals/results.json can't be read: it doesn't hold a JSON object.");
            }
            return new Evaluation(results);
        } catch (JacksonException e) {
            throw ProblemException.conflict("evals/results.json can't be read: it isn't valid JSON.");
        }
    }
}
