package app.turncheck.ai;

import app.turncheck.ai.LabelModel.ModelCallException;
import app.turncheck.ai.LabelModel.Reply;
import com.sun.net.httpserver.HttpServer;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

import java.io.IOException;
import java.net.InetSocketAddress;
import java.nio.charset.StandardCharsets;
import java.util.List;
import java.util.concurrent.atomic.AtomicReference;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

/** Runs the real SDK against a small local server, to check what is sent and how answers and errors are read. */
class AnthropicLabelModelTest {

    private static final JsonMapper JSON = JsonMapper.builder().build();

    private HttpServer server;
    private final AtomicReference<JsonNode> sent = new AtomicReference<>();
    private final AtomicReference<String> sentKey = new AtomicReference<>();
    private volatile int status = 200;
    private volatile String stopReason = "end_turn";

    @BeforeEach
    void start() throws IOException {
        server = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
        server.createContext("/v1/messages", exchange -> {
            sent.set(JSON.readTree(exchange.getRequestBody().readAllBytes()));
            sentKey.set(exchange.getRequestHeaders().getFirst("Authorization"));
            byte[] body = (status == 200 ? """
                    {"id":"msg_1","type":"message","role":"assistant","model":"claude-sonnet-5-6",
                     "content":[{"type":"text","text":"{\\"label\\":\\"damage\\"}"}],
                     "stop_reason":"%s","stop_sequence":null,"usage":{"input_tokens":1,"output_tokens":1}}""".formatted(stopReason)
                    : "{\"type\":\"error\",\"error\":{\"type\":\"authentication_error\",\"message\":\"no\"}}")
                    .getBytes(StandardCharsets.UTF_8);
            exchange.getResponseHeaders().add("content-type", "application/json");
            exchange.sendResponseHeaders(status, body.length);
            exchange.getResponseBody().write(body);
            exchange.close();
        });
        server.start();
    }

    @AfterEach
    void stop() {
        server.stop(0);
    }

    private AnthropicLabelModel model(String key) {
        return new AnthropicLabelModel(new AiProperties("claude-sonnet-5-6", "medium", key,
                "http://127.0.0.1:" + server.getAddress().getPort()));
    }

    @Test
    void sendsTheConfiguredModelAndTheRequiredJsonShape() throws Exception {
        Reply reply = model("test-key").ask("rules", "facts", Prompts.schema(Job.LABEL_WORSE_ITEM, 1));

        JsonNode request = sent.get();
        assertEquals("Bearer test-key", sentKey.get());
        assertEquals("claude-sonnet-5-6", request.get("model").asString());
        assertEquals("medium", request.get("output_config").get("effort").asString());
        JsonNode format = request.get("output_config").get("format");
        assertEquals("json_schema", format.get("type").asString());
        assertFalse(format.get("schema").get("additionalProperties").asBoolean());
        assertEquals(3, format.get("schema").get("properties").get("label").get("enum").size());

        assertEquals("{\"label\":\"damage\"}", reply.text());
        assertTrue(reply.complete());
        assertEquals("claude-sonnet-5-6", reply.model());
    }

    @Test
    void sendsPhotosAsImagesThatMustNotBeShrunk() throws Exception {
        Reply reply = model("test-key").askAboutPhotos("rules", List.of(new LabelModel.Text("Photo 1:"),
                new LabelModel.Image(new byte[]{1, 2, 3})), Prompts.schema(Job.LABEL_WORSE_ITEM, 1));
        JsonNode content = sent.get().get("messages").get(0).get("content");
        assertEquals("Photo 1:", content.get(0).get("text").asString());
        assertEquals("image/jpeg", content.get(1).get("source").get("media_type").asString());
        assertEquals("AQID", content.get(1).get("source").get("data").asString());
        assertEquals("error", content.get(1).get("transformations").get("oversized_image").asString());
        assertEquals("medium", sent.get().get("output_config").get("effort").asString());
        assertTrue(reply.complete());
    }

    @Test
    void anUnfinishedAnswerIsNotComplete() throws Exception {
        for (String reason : new String[]{"max_tokens", "refusal", "schema_enforcement_failed"}) {
            stopReason = reason;
            Reply reply = model("test-key").ask("rules", "facts", Prompts.schema(Job.COMPARE_NOTES, 1));
            assertEquals(reason, reply.stopReason());
            assertFalse(reply.complete());
        }
    }

    @Test
    void explainsARefusedKeyWithoutRepeatingIt() {
        status = 401;
        ModelCallException e = assertThrows(ModelCallException.class,
                () -> model("wrong-key").ask("rules", "facts", Prompts.schema(Job.LABEL_WORSE_ITEM, 1)));
        assertTrue(e.getMessage().contains("key was refused"));
        assertFalse(e.getMessage().contains("wrong-key"));
    }

    @Test
    void isUnavailableWithoutAKey() {
        assertFalse(model("").available());
        assertFalse(model(null).available());
        assertThrows(ModelCallException.class, () -> model("").ask("rules", "facts", Prompts.schema(Job.COMPARE_NOTES, 1)));
    }
}
