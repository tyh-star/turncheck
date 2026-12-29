package app.turncheck.inspection;

import java.time.LocalDate;
import java.util.List;

/** What the workbook says about the apartment at move-in. */
public record MoveInRecord(String property, LocalDate moveInDate, LocalDate moveOutDate, List<Row> rows) {

    /** @param rating null when the workbook has no rating */
    public record Row(int number, String room, String name, String age, Integer rating, String note) {
    }
}
