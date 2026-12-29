package app.turncheck.inspection;

import org.junit.jupiter.api.Test;

import java.io.ByteArrayInputStream;
import java.time.LocalDate;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

class MoveInImporterTest {

    private final MoveInImporter importer = new MoveInImporter();

    private MoveInRecord read(byte[] file) {
        return importer.read(new ByteArrayInputStream(file));
    }

    private String problem(byte[] file) {
        return assertThrows(ProblemException.class, () -> read(file)).getMessage();
    }

    @Test
    void readsPropertyDatesAndItems() {
        MoveInRecord record = read(TestFiles.workbook(
                new Object[]{1, "Hallway", "Coat shelf", "7 years", 4, "Solid"},
                new Object[]{"2", "Hallway", "Lamp", null, "3", null}));
        assertEquals("Apartment 7, Birch House", record.property());
        assertEquals(LocalDate.of(2023, 1, 1), record.moveInDate());
        assertEquals(LocalDate.of(2024, 2, 3), record.moveOutDate());
        assertEquals(new MoveInRecord.Row(1, "Hallway", "Coat shelf", "7 years", 4, "Solid"), record.rows().get(0));
        assertEquals(new MoveInRecord.Row(2, "Hallway", "Lamp", "", 3, ""), record.rows().get(1));
    }

    @Test
    void keepsAMissingRatingMissing() {
        assertNull(read(TestFiles.workbook(new Object[]{1, "Hallway", "Lamp", "", null, "Not checked"})).rows().getFirst().rating());
    }

    @Test
    void refusesWhatItCannotReadWithTheRowNumber() {
        assertTrue(problem(TestFiles.workbook(new Object[]{1, "Hallway", "Lamp", "", 7, ""})).contains("row 2"));
        assertTrue(problem(TestFiles.workbook(new Object[]{1, "Hallway", "Lamp", "", "good", ""})).contains("\"good\""));
        assertTrue(problem(TestFiles.workbook(new Object[]{1, "Hallway", "Lamp", "", 3.5, ""})).contains("3.5"));
        assertTrue(problem(TestFiles.workbook(new Object[]{1, "", "Lamp", "", 3, ""})).contains("room"));
        assertTrue(problem(TestFiles.workbook(new Object[]{1, "A", "Lamp", "", 3, ""}, new Object[]{1, "A", "Door", "", 3, ""}))
                .contains("twice"));
        assertTrue(problem(new byte[]{1, 2, 3}).contains("Excel"));
    }
}
