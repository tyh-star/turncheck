package app.turncheck.ai;

import java.util.List;
import java.util.Map;

/** One question to a language model with a required JSON shape. */
public interface LabelModel {

    boolean available();

    String modelId();

    Reply ask(String system, String user, Map<String, Object> jsonSchema) throws ModelCallException;

    /** The same with photos in the question. It gives up sooner, because somebody in the room is waiting. */
    Reply askAboutPhotos(String system, List<Part> question, Map<String, Object> jsonSchema) throws ModelCallException;

    /** One piece of a question. */
    sealed interface Part permits Text, Image {
    }

    record Text(String text) implements Part {
    }

    record Image(byte[] jpeg) implements Part {
    }

    /**
     * @param text       the raw JSON text, exactly as returned; may be empty
     * @param stopReason why the model stopped, for example "end_turn"
     * @param model      the model that answered
     */
    record Reply(String text, String stopReason, String model) {

        public boolean complete() {
            return "end_turn".equals(stopReason);
        }
    }

    /** The request itself failed: no network, a bad key, a rate limit and so on. */
    class ModelCallException extends Exception {
        public ModelCallException(String message, Throwable cause) {
            super(message, cause);
        }
    }
}
