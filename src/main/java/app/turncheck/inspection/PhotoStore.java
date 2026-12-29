package app.turncheck.inspection;

import app.turncheck.ai.photo.PhotoFile;
import com.drew.imaging.ImageMetadataReader;
import com.drew.imaging.ImageProcessingException;
import com.drew.metadata.Metadata;
import com.drew.metadata.MetadataException;
import com.drew.metadata.exif.ExifIFD0Directory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;

import javax.imageio.IIOImage;
import javax.imageio.ImageIO;
import javax.imageio.ImageReadParam;
import javax.imageio.ImageReader;
import javax.imageio.ImageWriteParam;
import javax.imageio.ImageWriter;
import javax.imageio.stream.ImageInputStream;
import javax.imageio.stream.ImageOutputStream;
import java.awt.Color;
import java.awt.Graphics2D;
import java.awt.RenderingHints;
import java.awt.geom.AffineTransform;
import java.awt.image.BufferedImage;
import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.Iterator;
import java.util.UUID;

/**
 * Keeps photos in a local folder. Every upload is decoded and drawn into a new JPEG, so no metadata
 * (location, device, time) from the original file is ever written to disk.
 */
@Component
public class PhotoStore {

    static final int MAX_EDGE = 1600;
    private static final long MAX_PIXELS = 120_000_000L;
    private static final float QUALITY = 0.88f;

    public record Stored(String id, int width, int height) {
    }

    private final Path folder;

    public PhotoStore(@Value("${turncheck.data-dir}") String dataDir) throws IOException {
        this.folder = Files.createDirectories(Path.of(dataDir).toAbsolutePath().normalize().resolve("photos"));
    }

    public Stored save(byte[] upload) {
        PhotoFile clean = clean(upload);
        String id = UUID.randomUUID().toString();
        try {
            Files.write(file(id), clean.jpeg());
        } catch (IOException e) {
            throw new ProblemException("The photo could not be saved on this computer. Check the free disk space.");
        }
        return new Stored(id, clean.width(), clean.height());
    }

    /** The photo as the app keeps and sends it: upright, not too large, without metadata. */
    public static PhotoFile clean(byte[] upload) {
        BufferedImage picture = redraw(upload);
        try {
            return new PhotoFile(encode(picture), picture.getWidth(), picture.getHeight());
        } catch (IOException e) {
            throw new ProblemException("The photo could not be converted.");
        }
    }

    public byte[] read(String id) {
        try {
            return Files.readAllBytes(file(id));
        } catch (IOException e) {
            throw ProblemException.notFound("This photo file is missing.");
        }
    }

    public void delete(String id) {
        try {
            Files.deleteIfExists(file(id));
        } catch (IOException e) {
            throw new ProblemException("The photo file could not be deleted.");
        }
    }

    private Path file(String id) {
        // Only generated ids are accepted, so a request can never point at another file.
        return folder.resolve(UUID.fromString(id) + ".jpg");
    }

    static BufferedImage redraw(byte[] upload) {
        BufferedImage source = decode(upload);
        int orientation = orientation(upload);
        boolean sideways = orientation >= 5;
        int uprightWidth = sideways ? source.getHeight() : source.getWidth();
        int uprightHeight = sideways ? source.getWidth() : source.getHeight();
        double scale = Math.min(1.0, (double) MAX_EDGE / Math.max(uprightWidth, uprightHeight));
        int width = Math.max(1, (int) Math.round(uprightWidth * scale));
        int height = Math.max(1, (int) Math.round(uprightHeight * scale));

        BufferedImage clean = new BufferedImage(width, height, BufferedImage.TYPE_INT_RGB);
        Graphics2D g = clean.createGraphics();
        g.setColor(Color.WHITE);
        g.fillRect(0, 0, width, height);
        g.setRenderingHint(RenderingHints.KEY_INTERPOLATION, RenderingHints.VALUE_INTERPOLATION_BICUBIC);
        g.setRenderingHint(RenderingHints.KEY_RENDERING, RenderingHints.VALUE_RENDER_QUALITY);
        AffineTransform transform = AffineTransform.getScaleInstance(
                (double) width / uprightWidth, (double) height / uprightHeight);
        transform.concatenate(upright(orientation, source.getWidth(), source.getHeight()));
        g.drawImage(source, transform, null);
        g.dispose();
        return clean;
    }

    private static BufferedImage decode(byte[] upload) {
        try (ImageInputStream input = ImageIO.createImageInputStream(new ByteArrayInputStream(upload))) {
            Iterator<ImageReader> readers = ImageIO.getImageReaders(input);
            if (!readers.hasNext()) {
                throw new ProblemException("This file is not a photo the app can read. Use a JPEG or PNG file.");
            }
            ImageReader reader = readers.next();
            try {
                reader.setInput(input, true, true);
                int width = reader.getWidth(0);
                int height = reader.getHeight(0);
                if ((long) width * height > MAX_PIXELS) {
                    throw new ProblemException("This photo is too large. Use one under 120 megapixels.");
                }
                // Very large photos are read at a lower resolution to keep memory use small.
                ImageReadParam param = reader.getDefaultReadParam();
                int step = Math.max(1, Math.max(width, height) / (MAX_EDGE * 2));
                param.setSourceSubsampling(step, step, 0, 0);
                return reader.read(0, param);
            } finally {
                reader.dispose();
            }
        } catch (IOException | IndexOutOfBoundsException | IllegalArgumentException e) {
            throw new ProblemException("This photo is damaged or in a format the app can't read. Use a JPEG or PNG file.");
        }
    }

    private static int orientation(byte[] upload) {
        try {
            Metadata metadata = ImageMetadataReader.readMetadata(new ByteArrayInputStream(upload));
            ExifIFD0Directory exif = metadata.getFirstDirectoryOfType(ExifIFD0Directory.class);
            if (exif != null && exif.containsTag(ExifIFD0Directory.TAG_ORIENTATION)) {
                int value = exif.getInt(ExifIFD0Directory.TAG_ORIENTATION);
                return value >= 1 && value <= 8 ? value : 1;
            }
        } catch (IOException | ImageProcessingException | MetadataException e) {
            // No readable orientation: keep the picture as it is stored.
        }
        return 1;
    }

    /** Maps stored pixels to an upright picture for the eight EXIF orientations. */
    private static AffineTransform upright(int orientation, int w, int h) {
        return switch (orientation) {
            case 2 -> new AffineTransform(-1, 0, 0, 1, w, 0);
            case 3 -> new AffineTransform(-1, 0, 0, -1, w, h);
            case 4 -> new AffineTransform(1, 0, 0, -1, 0, h);
            case 5 -> new AffineTransform(0, 1, 1, 0, 0, 0);
            case 6 -> new AffineTransform(0, 1, -1, 0, h, 0);
            case 7 -> new AffineTransform(0, -1, -1, 0, h, w);
            case 8 -> new AffineTransform(0, -1, 1, 0, 0, w);
            default -> new AffineTransform();
        };
    }

    private static byte[] encode(BufferedImage image) throws IOException {
        ImageWriter writer = ImageIO.getImageWritersByFormatName("jpeg").next();
        ByteArrayOutputStream bytes = new ByteArrayOutputStream();
        try (ImageOutputStream output = ImageIO.createImageOutputStream(bytes)) {
            writer.setOutput(output);
            ImageWriteParam param = writer.getDefaultWriteParam();
            param.setCompressionMode(ImageWriteParam.MODE_EXPLICIT);
            param.setCompressionQuality(QUALITY);
            writer.write(null, new IIOImage(image, null, null), param);
        } finally {
            writer.dispose();
        }
        return bytes.toByteArray();
    }
}
