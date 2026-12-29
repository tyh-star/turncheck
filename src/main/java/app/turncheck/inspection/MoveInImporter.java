package app.turncheck.inspection;

import org.apache.poi.EncryptedDocumentException;
import org.apache.poi.openxml4j.exceptions.OpenXML4JRuntimeException;
import org.apache.poi.ss.usermodel.Cell;
import org.apache.poi.ss.usermodel.DataFormatter;
import org.apache.poi.ss.usermodel.Row;
import org.apache.poi.ss.usermodel.Sheet;
import org.apache.poi.ss.usermodel.Workbook;
import org.apache.poi.ss.usermodel.WorkbookFactory;
import org.springframework.stereotype.Component;

import java.io.IOException;
import java.io.InputStream;
import java.math.BigDecimal;
import java.time.LocalDate;
import java.time.format.DateTimeParseException;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * Reads the Move-in tab, plus the property and dates from the first tab.
 * The Move-out tab is never read: move-out is entered by a person.
 */
@Component
public class MoveInImporter {

    private static final Pattern PROPERTY = Pattern.compile("apartment\\s+(\\S+)\\s+at\\s+([^.]+)\\.", Pattern.CASE_INSENSITIVE);
    private static final Pattern MOVED_IN = Pattern.compile("moved in on (\\d{4}-\\d{2}-\\d{2})", Pattern.CASE_INSENSITIVE);
    private static final Pattern LEFT = Pattern.compile("left on (\\d{4}-\\d{2}-\\d{2})", Pattern.CASE_INSENSITIVE);

    private final DataFormatter formatter = new DataFormatter(Locale.ROOT);

    public MoveInRecord read(InputStream file) {
        try (Workbook workbook = WorkbookFactory.create(file)) {
            Sheet moveIn = findSheet(workbook, "Move-in");
            if (moveIn == null) {
                throw new ProblemException("This workbook has no tab named \"Move-in\".");
            }
            String intro = introText(workbook, moveIn);
            Matcher property = PROPERTY.matcher(intro);
            return new MoveInRecord(
                    property.find() ? "Apartment " + property.group(1) + ", " + property.group(2).strip() : "",
                    date(MOVED_IN, intro), date(LEFT, intro), rows(moveIn));
        } catch (IOException | EncryptedDocumentException | OpenXML4JRuntimeException | IllegalArgumentException e) {
            throw new ProblemException("This file can't be read as an Excel workbook (.xlsx).");
        }
    }

    private List<MoveInRecord.Row> rows(Sheet sheet) {
        Row header = sheet.getRow(sheet.getFirstRowNum());
        if (header == null) {
            throw new ProblemException("The Move-in tab is empty.");
        }
        Map<String, Integer> columns = new HashMap<>();
        for (Cell cell : header) {
            columns.put(text(cell).toLowerCase(Locale.ROOT), cell.getColumnIndex());
        }
        int number = column(columns, "item");
        int room = column(columns, "room");
        int name = column(columns, "what to check");
        int age = column(columns, "age at move-in");
        int rating = column(columns, "rating (1 to 5)");
        int note = column(columns, "note");

        List<MoveInRecord.Row> rows = new ArrayList<>();
        Set<Integer> seen = new HashSet<>();
        for (int i = header.getRowNum() + 1; i <= sheet.getLastRowNum(); i++) {
            Row row = sheet.getRow(i);
            if (row == null || (text(row.getCell(number)).isEmpty() && text(row.getCell(name)).isEmpty())) {
                continue;
            }
            int line = i + 1;
            Integer itemNumber = wholeNumber(text(row.getCell(number)));
            if (itemNumber == null || itemNumber < 1) {
                throw new ProblemException("Move-in tab, row " + line + ": the item number is missing or not a whole number.");
            }
            if (!seen.add(itemNumber)) {
                throw new ProblemException("Move-in tab, row " + line + ": item " + itemNumber + " appears twice.");
            }
            if (text(row.getCell(room)).isEmpty() || text(row.getCell(name)).isEmpty()) {
                throw new ProblemException("Move-in tab, row " + line + ": the room or the item name is missing.");
            }
            rows.add(new MoveInRecord.Row(itemNumber, text(row.getCell(room)), text(row.getCell(name)),
                    text(row.getCell(age)), rating(text(row.getCell(rating)), line), text(row.getCell(note))));
        }
        if (rows.isEmpty()) {
            throw new ProblemException("The Move-in tab has no items.");
        }
        return rows;
    }

    private static Integer rating(String value, int line) {
        if (value.isEmpty()) {
            return null;
        }
        Integer rating = wholeNumber(value);
        if (rating == null || rating < 1 || rating > 5) {
            throw new ProblemException("Move-in tab, row " + line + ": the rating \"" + value
                    + "\" is not a whole number from 1 to 5. Correct it, or leave it empty if it is missing.");
        }
        return rating;
    }

    private static Integer wholeNumber(String value) {
        try {
            return new BigDecimal(value).intValueExact();
        } catch (ArithmeticException | NumberFormatException e) {
            return null;
        }
    }

    private static int column(Map<String, Integer> columns, String title) {
        Integer index = columns.get(title);
        if (index == null) {
            throw new ProblemException("The Move-in tab has no column named \"" + title + "\".");
        }
        return index;
    }

    private String introText(Workbook workbook, Sheet moveIn) {
        Sheet first = workbook.getSheetAt(0);
        if (first == moveIn) {
            return "";
        }
        StringBuilder text = new StringBuilder();
        for (Row row : first) {
            for (Cell cell : row) {
                text.append(text(cell)).append('\n');
            }
        }
        return text.toString();
    }

    private static LocalDate date(Pattern pattern, String text) {
        Matcher matcher = pattern.matcher(text);
        try {
            return matcher.find() ? LocalDate.parse(matcher.group(1)) : null;
        } catch (DateTimeParseException e) {
            return null;
        }
    }

    private static Sheet findSheet(Workbook workbook, String name) {
        for (Sheet sheet : workbook) {
            if (sheet.getSheetName().strip().equalsIgnoreCase(name)) {
                return sheet;
            }
        }
        return null;
    }

    private String text(Cell cell) {
        return cell == null ? "" : formatter.formatCellValue(cell).strip();
    }
}
