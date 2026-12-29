package app.turncheck.inspection;

import org.apache.poi.ss.usermodel.Row;
import org.apache.poi.ss.usermodel.Sheet;
import org.apache.poi.xssf.usermodel.XSSFWorkbook;

import javax.imageio.ImageIO;
import java.awt.Color;
import java.awt.image.BufferedImage;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.nio.ByteBuffer;
import java.nio.charset.StandardCharsets;

/** Builds small invented workbooks and photos for tests. */
public final class TestFiles {

    private static final String[] HEADER = {"Item", "Room", "What to check", "Age at move-in", "Rating (1 to 5)", "Note"};

    private TestFiles() {
    }

    public static byte[] workbook(Object[]... rows) {
        try (XSSFWorkbook book = new XSSFWorkbook(); ByteArrayOutputStream out = new ByteArrayOutputStream()) {
            Sheet intro = book.createSheet("Read first");
            intro.createRow(0).createCell(0).setCellValue(
                    "This is apartment 7 at Birch House. The tenant moved in on 2023-01-01 and left on 2024-02-03.");
            Sheet sheet = book.createSheet("Move-in");
            fill(sheet.createRow(0), HEADER);
            for (int i = 0; i < rows.length; i++) {
                fill(sheet.createRow(i + 1), rows[i]);
            }
            book.write(out);
            return out.toByteArray();
        } catch (IOException e) {
            throw new IllegalStateException(e);
        }
    }

    private static void fill(Row row, Object[] values) {
        for (int i = 0; i < values.length; i++) {
            if (values[i] instanceof Number n) {
                row.createCell(i).setCellValue(n.doubleValue());
            } else if (values[i] != null) {
                row.createCell(i).setCellValue(values[i].toString());
            }
        }
    }

    /** A picture whose left half is red and right half is blue. */
    public static byte[] jpeg(int width, int height) {
        BufferedImage image = new BufferedImage(width, height, BufferedImage.TYPE_INT_RGB);
        for (int x = 0; x < width; x++) {
            for (int y = 0; y < height; y++) {
                image.setRGB(x, y, (x < width / 2 ? Color.RED : Color.BLUE).getRGB());
            }
        }
        ByteArrayOutputStream out = new ByteArrayOutputStream();
        try {
            ImageIO.write(image, "jpeg", out);
        } catch (IOException e) {
            throw new IllegalStateException(e);
        }
        return out.toByteArray();
    }

    /** Adds an EXIF block with an orientation, a camera name and a GPS position. */
    public static byte[] withExif(byte[] jpeg, int orientation) {
        byte[] make = "SecretCam\0".getBytes(StandardCharsets.US_ASCII);
        int gpsAt = 8 + 2 + 3 * 12 + 4;
        int makeAt = gpsAt + 2 + 2 * 12 + 4;
        int latAt = makeAt + make.length;
        ByteBuffer tiff = ByteBuffer.allocate(latAt + 24);
        tiff.put("MM".getBytes(StandardCharsets.US_ASCII)).putShort((short) 42).putInt(8);
        tiff.putShort((short) 3);
        tiff.putShort((short) 0x010F).putShort((short) 2).putInt(make.length).putInt(makeAt);
        tiff.putShort((short) 0x0112).putShort((short) 3).putInt(1).putShort((short) orientation).putShort((short) 0);
        tiff.putShort((short) 0x8825).putShort((short) 4).putInt(1).putInt(gpsAt);
        tiff.putInt(0);
        tiff.putShort((short) 2);
        tiff.putShort((short) 1).putShort((short) 2).putInt(2).put(new byte[]{'N', 0, 0, 0});
        tiff.putShort((short) 2).putShort((short) 5).putInt(3).putInt(latAt);
        tiff.putInt(0);
        tiff.put(make);
        tiff.putInt(43).putInt(1).putInt(39).putInt(1).putInt(0).putInt(1);
        byte[] body = tiff.array();

        ByteBuffer out = ByteBuffer.allocate(jpeg.length + body.length + 10);
        out.put(jpeg, 0, 2);
        out.put((byte) 0xFF).put((byte) 0xE1).putShort((short) (body.length + 8));
        out.put("Exif\0\0".getBytes(StandardCharsets.US_ASCII)).put(body);
        out.put(jpeg, 2, jpeg.length - 2);
        return out.array();
    }
}
