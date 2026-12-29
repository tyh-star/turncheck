package app.turncheck.ai;

import org.apache.poi.ss.usermodel.Cell;
import org.apache.poi.ss.usermodel.DataFormatter;
import org.apache.poi.ss.usermodel.Row;
import org.apache.poi.ss.usermodel.WorkbookFactory;
import org.junit.jupiter.api.Test;

import java.nio.file.Files;
import java.nio.file.Path;
import java.util.List;
import java.util.Locale;

import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.junit.jupiter.api.Assumptions.assumeTrue;

class PromptsTest {

    /** An example from the inspection would make the evaluation meaningless. Needs the workbook on this computer. */
    @Test
    void holdNoNoteFromTheOfficialWorkbook() throws Exception {
        Path file = Path.of("input", "Project 2 sample data.xlsx");
        assumeTrue(Files.exists(file), "official workbook not on this computer");
        String prompts = "";
        for (Job job : Job.values()) {
            prompts += Prompts.system(job, 1) + Prompts.system(job, 2) + Prompts.schema(job, 1) + Prompts.schema(job, 2);
        }
        prompts = prompts.toLowerCase(Locale.ROOT);
        int notes = 0;
        try (var book = WorkbookFactory.create(file.toFile(), null, true)) {
            for (String tab : List.of("Move-in", "Move-out")) {
                for (Row row : book.getSheet(tab)) {
                    Cell last = row.getCell(row.getLastCellNum() - 1);
                    String note = new DataFormatter().formatCellValue(last).strip().toLowerCase(Locale.ROOT);
                    if (row.getRowNum() > 0 && note.contains(" ")) {
                        notes++;
                        assertFalse(prompts.contains(note), "a prompt contains a note from the workbook");
                    }
                }
            }
        }
        assertTrue(notes > 20, "the notes were found");
    }
}
