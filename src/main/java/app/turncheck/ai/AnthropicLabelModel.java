package app.turncheck.ai;

import com.anthropic.client.AnthropicClient;
import com.anthropic.client.okhttp.AnthropicOkHttpClient;
import com.anthropic.core.JsonValue;
import com.anthropic.errors.AnthropicException;
import com.anthropic.errors.AnthropicIoException;
import com.anthropic.errors.AnthropicServiceException;
import com.anthropic.errors.PermissionDeniedException;
import com.anthropic.errors.RateLimitException;
import com.anthropic.errors.UnauthorizedException;
import com.anthropic.models.messages.Base64ImageSource;
import com.anthropic.models.messages.ContentBlockParam;
import com.anthropic.models.messages.ImageBlockParam;
import com.anthropic.models.messages.ImageTransformationsParam;
import com.anthropic.models.messages.JsonOutputFormat;
import com.anthropic.models.messages.Message;
import com.anthropic.models.messages.MessageCreateParams;
import com.anthropic.models.messages.OutputConfig;
import org.springframework.stereotype.Component;

import java.io.InterruptedIOException;
import java.time.Duration;
import java.util.Base64;
import java.util.List;
import java.util.Map;
import java.util.function.UnaryOperator;

/** Calls Claude through the official SDK, with the answer held to a JSON schema (output_config.format). */
@Component
class AnthropicLabelModel implements LabelModel {

    private final AiProperties properties;
    private final AnthropicClient client;
    private final AnthropicClient photoClient;

    AnthropicLabelModel(AiProperties properties) {
        this.properties = properties;
        String key = properties.apiKey();
        if (key == null || key.isBlank()) {
            this.client = null;
            this.photoClient = null;
            return;
        }
        AnthropicOkHttpClient.Builder builder = AnthropicOkHttpClient.builder()
                .apiKey(key.strip())
                .timeout(Duration.ofSeconds(90))
                .maxRetries(2);
        if (properties.baseUrl() != null && !properties.baseUrl().isBlank()) {
            builder.baseUrl(properties.baseUrl().strip());
        }
        this.client = builder.build();
        this.photoClient = client.withOptions(options -> options.timeout(Duration.ofSeconds(60)).maxRetries(1));
    }

    @Override
    public boolean available() {
        return client != null;
    }

    @Override
    public String modelId() {
        return properties.model();
    }

    @Override
    public Reply ask(String system, String user, Map<String, Object> jsonSchema) throws ModelCallException {
        return send(client, system, question -> question.addUserMessage(user), jsonSchema);
    }

    @Override
    public Reply askAboutPhotos(String system, List<Part> question, Map<String, Object> jsonSchema) throws ModelCallException {
        List<ContentBlockParam> blocks = question.stream().map(AnthropicLabelModel::block).toList();
        return send(photoClient, system, message -> message.addUserMessageOfContentBlockParams(blocks), jsonSchema);
    }

    private static ContentBlockParam block(Part part) {
        return switch (part) {
            case Text text -> ContentBlockParam.ofText(text.text());
            case Image image -> ContentBlockParam.ofImage(ImageBlockParam.builder()
                    .source(Base64ImageSource.builder().mediaType(Base64ImageSource.MediaType.IMAGE_JPEG)
                            .data(Base64.getEncoder().encodeToString(image.jpeg())).build())
                    // Boxes come back in pixels of the photo. If a model had to shrink it, they would be wrong without notice.
                    .transformations(ImageTransformationsParam.builder()
                            .oversizedImage(ImageTransformationsParam.OversizedImage.ERROR).build())
                    .build());
        };
    }

    private Reply send(AnthropicClient client, String system, UnaryOperator<MessageCreateParams.Builder> addQuestion,
                       Map<String, Object> jsonSchema) throws ModelCallException {
        if (client == null) {
            throw new ModelCallException("ANTHROPIC_API_KEY is not set.", null);
        }
        JsonOutputFormat.Schema.Builder schema = JsonOutputFormat.Schema.builder();
        jsonSchema.forEach((name, value) -> schema.putAdditionalProperty(name, JsonValue.from(value)));
        MessageCreateParams params = addQuestion.apply(MessageCreateParams.builder()
                .model(properties.model())
                .maxTokens(8000L)
                .system(system)
                .outputConfig(OutputConfig.builder()
                        .effort(OutputConfig.Effort.of(properties.effort()))
                        .format(JsonOutputFormat.builder().schema(schema.build()).build())
                        .build()))
                .build();
        try {
            Message message = client.messages().create(params);
            String text = message.content().stream()
                    .flatMap(block -> block.text().stream())
                    .reduce((earlier, last) -> last)
                    .map(block -> block.text())
                    .orElse("");
            String stopReason = message.stopReason().map(Object::toString).orElse("none");
            return new Reply(text, stopReason, message.model().toString());
        } catch (UnauthorizedException | PermissionDeniedException e) {
            throw new ModelCallException("The API key was refused (HTTP " + e.statusCode() + ").", e);
        } catch (RateLimitException e) {
            throw new ModelCallException("The API rate limit was reached. Try again in a minute.", e);
        } catch (AnthropicServiceException e) {
            throw new ModelCallException("The API returned an error (HTTP " + e.statusCode() + ").", e);
        } catch (AnthropicIoException e) {
            throw new ModelCallException(timedOut(e) ? "The AI did not answer in time."
                    : "The API could not be reached. Check the internet connection.", e);
        } catch (AnthropicException e) {
            throw new ModelCallException("The API answer could not be read.", e);
        }
    }

    private static boolean timedOut(Throwable e) {
        return e != null && (e instanceof InterruptedIOException || timedOut(e.getCause()));
    }
}
