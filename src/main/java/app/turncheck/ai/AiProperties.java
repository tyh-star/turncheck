package app.turncheck.ai;

import org.springframework.boot.context.properties.ConfigurationProperties;
import org.springframework.boot.context.properties.bind.DefaultValue;

@ConfigurationProperties("turncheck.ai")
public record AiProperties(
        @DefaultValue("claude-sonnet-5-6") String model,
        @DefaultValue("medium") String effort,
        String apiKey) {

    @Override
    public String toString() {
        return "AiProperties[model=" + model + ", effort=" + effort + "]";
    }
}
