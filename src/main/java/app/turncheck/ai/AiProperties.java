package app.turncheck.ai;

import org.springframework.boot.context.properties.ConfigurationProperties;
import org.springframework.boot.context.properties.bind.DefaultValue;

@ConfigurationProperties("turncheck.ai")
public record AiProperties(
        @DefaultValue("claude-sonnet-5-6") String model,
        @DefaultValue("medium") String effort,
        String apiKey,
        /* Only for a proxy or a test server. Empty means the normal API address. */
        String baseUrl) {

    @Override
    public String toString() {
        return "AiProperties[model=" + model + ", effort=" + effort + "]";
    }
}
