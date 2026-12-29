package app.turncheck.inspection;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;

import java.io.IOException;
import java.nio.file.DirectoryStream;
import java.nio.file.Files;
import java.nio.file.Path;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.util.HashSet;
import java.util.HexFormat;
import java.util.Set;

/**
 * Knows the demo photos by their content. The report credits their photographer when one of them is in the
 * record, and never puts that credit under anyone else's photos.
 */
@Component
public class StandInPhotos {

    private final Path sources;
    private final Set<String> known = new HashSet<>();

    StandInPhotos(@Value("${turncheck.demo-photos-dir}") Path folder) throws IOException {
        this.sources = folder.resolve("SOURCES.md");
        if (Files.isDirectory(folder)) {
            try (DirectoryStream<Path> photos = Files.newDirectoryStream(folder, "*.jpg")) {
                for (Path photo : photos) {
                    known.add(sha256(Files.readAllBytes(photo)));
                }
            }
        }
    }

    boolean contains(byte[] upload) {
        return known.contains(sha256(upload));
    }

    /** Where the photos come from, as written beside them. */
    public String sources() {
        try {
            return Files.readString(sources);
        } catch (IOException e) {
            throw ProblemException.notFound("The file demo/photos/SOURCES.md is missing.");
        }
    }

    private static String sha256(byte[] bytes) {
        try {
            return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(bytes));
        } catch (NoSuchAlgorithmException e) {
            throw new IllegalStateException(e);
        }
    }
}
