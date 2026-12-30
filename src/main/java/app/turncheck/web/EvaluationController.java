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

/** Passes on the result files in evals as they are on disk at this moment. No result is kept in the code. */
@RestController
class EvaluationController {

    private static final JsonMapper JSON = JsonMapper.builder().build();
    private final Path folder;

    /** @param results null when there is no such file, so nothing has been measured */
    record Evaluation(JsonNode results) {
    }

    /**
     * @param truth     which pairs show different places, as written down before the run
     * @param samePlace which pairs show the same place
     */
    record PhotoPairs(JsonNode results, JsonNode truth, JsonNode samePlace) {
    }

    EvaluationController(@Value("${turncheck.evals-dir}") Path folder) {
        this.folder = folder;
    }

    @GetMapping("/api/evaluation")
    Evaluation labels() {
        return new Evaluation(read("results.json"));
    }

    @GetMapping("/api/evaluation/photos")
    Evaluation photos() {
        return new Evaluation(read("photos/photo-results.json"));
    }

    @GetMapping("/api/evaluation/photo-pairs")
    PhotoPairs photoPairs() {
        return new PhotoPairs(read("photo-pairs/photo-pairs-run.json"), read("photo-pairs/truth.json"),
                read("photo-pairs/same-place.json"));
    }

    private JsonNode read(String name) {
        Path file = folder.resolve(name);
        if (!Files.exists(file)) {
            return null;
        }
        try {
            JsonNode results = JSON.readTree(file.toFile());
            if (!results.isObject()) {
                throw ProblemException.conflict("evals/" + name + " can't be read: it doesn't hold a JSON object.");
            }
            return results;
        } catch (JacksonException e) {
            throw ProblemException.conflict("evals/" + name + " can't be read: it isn't valid JSON.");
        }
    }
}
