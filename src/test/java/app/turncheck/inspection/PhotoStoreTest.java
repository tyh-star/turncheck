package app.turncheck.inspection;

import com.drew.imaging.ImageMetadataReader;
import com.drew.metadata.Metadata;
import com.drew.metadata.exif.ExifIFD0Directory;
import com.drew.metadata.exif.GpsDirectory;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

import java.awt.Color;
import java.awt.image.BufferedImage;
import java.io.ByteArrayInputStream;
import java.nio.charset.StandardCharsets;
import java.nio.file.Path;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

class PhotoStoreTest {

    @TempDir
    Path folder;

    @Test
    void removesLocationAndCameraDetails() throws Exception {
        byte[] upload = TestFiles.withExif(TestFiles.jpeg(80, 40), 1);
        Metadata before = ImageMetadataReader.readMetadata(new ByteArrayInputStream(upload));
        assertNotNull(before.getFirstDirectoryOfType(GpsDirectory.class), "the test photo really has a location");

        PhotoStore store = new PhotoStore(folder.toString());
        byte[] saved = store.read(store.save(upload).id());

        Metadata after = ImageMetadataReader.readMetadata(new ByteArrayInputStream(saved));
        assertNull(after.getFirstDirectoryOfType(GpsDirectory.class));
        assertNull(after.getFirstDirectoryOfType(ExifIFD0Directory.class));
        String raw = new String(saved, StandardCharsets.ISO_8859_1);
        assertFalse(raw.contains("SecretCam"));
        assertFalse(raw.contains("Exif"));
    }

    @Test
    void turnsASidewaysPhonePhotoUpright() {
        // Orientation 6: the stored picture must be turned a quarter clockwise. Red was left, so it ends on top.
        BufferedImage upright = PhotoStore.redraw(TestFiles.withExif(TestFiles.jpeg(80, 40), 6));
        assertEquals(40, upright.getWidth());
        assertEquals(80, upright.getHeight());
        assertTrue(new Color(upright.getRGB(20, 10)).getRed() > 200);
        assertTrue(new Color(upright.getRGB(20, 70)).getBlue() > 200);
    }

    @Test
    void shrinksLargePhotos() {
        BufferedImage small = PhotoStore.redraw(TestFiles.jpeg(4000, 1000));
        assertEquals(PhotoStore.MAX_EDGE, small.getWidth());
        assertEquals(400, small.getHeight());
    }

    @Test
    void refusesFilesThatAreNotPhotos() throws Exception {
        PhotoStore store = new PhotoStore(folder.toString());
        assertThrows(ProblemException.class, () -> store.save("hello".getBytes(StandardCharsets.UTF_8)));
        assertThrows(ProblemException.class, () -> store.save(new byte[0]));
    }
}
