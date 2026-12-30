package app.turncheck.inspection;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;
import tools.jackson.core.type.TypeReference;
import tools.jackson.databind.DeserializationFeature;
import tools.jackson.databind.json.JsonMapper;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.util.HashMap;
import java.util.HexFormat;
import java.util.List;
import java.util.Map;

/**
 * Knows the demo photos by their content, and who took them, from credits.json beside them. So the report credits
 * exactly the photographers whose photos are in the record, and never anyone else's photos.
 */
@Component
public class StandInPhotos {

    /** @param photographerLink the photographer's own page, or null */
    public record Credit(String file, String photographer, String photographerLink, String licence, String licenceLink,
                         String source, boolean cropped) {
    }

    private static final JsonMapper JSON = JsonMapper.builder()
            .disable(DeserializationFeature.FAIL_ON_UNKNOWN_PROPERTIES).build();

    private final Map<String, Credit> byContent = new HashMap<>();
    private final Map<String, Credit> byFile = new HashMap<>();

    StandInPhotos(@Value("${turncheck.demo-photos-dir}") Path folder) throws IOException {
        Path credits = folder.resolve("credits.json");
        if (!Files.exists(credits)) {
            return;
        }
        for (Credit credit : JSON.readValue(Files.readAllBytes(credits), new TypeReference<List<Credit>>() { })) {
            Path photo = folder.resolve(credit.file());
            if (Files.exists(photo)) {
                byContent.put(sha256(Files.readAllBytes(photo)), credit);
                byFile.put(credit.file(), credit);
            }
        }
    }

    /** The name of the demo photo with exactly this content, or null when it is anyone else's photo. */
    String fileOf(byte[] upload) {
        Credit credit = byContent.get(sha256(upload));
        return credit == null ? null : credit.file();
    }

    /** Null for a photo that is not a demo photo. */
    Credit credit(String file) {
        return file == null ? null : byFile.get(file);
    }

    private static String sha256(byte[] bytes) {
        try {
            return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(bytes));
        } catch (NoSuchAlgorithmException e) {
            throw new IllegalStateException(e);
        }
    }
}
