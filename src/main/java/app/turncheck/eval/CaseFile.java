package app.turncheck.eval;

import app.turncheck.ai.ItemFacts;
import app.turncheck.compare.Outcome;
import app.turncheck.compare.RatingComparison;
import org.apache.commons.csv.CSVFormat;
import org.apache.commons.csv.CSVParser;
import org.apache.commons.csv.CSVRecord;

import java.io.IOException;
import java.io.StringReader;
import java.nio.ByteBuffer;
import java.nio.charset.CharacterCodingException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.Set;

/** Reads evaluation cases. Anything unclear is an error before the first request, never a guess. */
record CaseFile(List<Case> cases, List<String> ignoredColumns) {

    static final List<String> COLUMNS = List.of("id", "room", "item", "age_at_move_in", "move_in_rating",
            "move_in_note", "move_out_rating", "move_out_note");

    /** @param sameRating true when the question is whether there is a new problem */
    record Case(String id, ItemFacts facts, boolean sameRating) {
    }

    static CaseFile read(Path file) throws IOException {
        List<String> problems = new ArrayList<>();
        List<Case> cases = new ArrayList<>();
        try (CSVParser csv = CSVFormat.RFC4180.builder().setHeader().setSkipHeaderRecord(true)
                .setIgnoreEmptyLines(true).setTrim(true).get().parse(new StringReader(text(file)))) {
            List<String> header = csv.getHeaderNames();
            List<String> missing = COLUMNS.stream().filter(c -> !header.contains(c)).toList();
            if (!missing.isEmpty()) {
                throw new EvaluationException("The file has no column named: " + String.join(", ", missing));
            }
            Set<String> ids = new HashSet<>();
            for (CSVRecord row : csv) {
                String where = "Case " + (cases.size() + problems.size() + 1);
                if (!row.isConsistent()) {
                    problems.add(where + ": it has " + row.size() + " values for " + header.size()
                            + " columns. Put quotes around text that contains a comma.");
                    continue;
                }
                String id = row.get("id");
                where += id.isEmpty() ? "" : " (id " + id + ")";
                Integer in = rating(row.get("move_in_rating"));
                Integer out = rating(row.get("move_out_rating"));
                Outcome outcome = in == null || out == null ? null : RatingComparison.compare(in, out);
                if (id.isEmpty()) {
                    problems.add(where + ": the id is empty.");
                } else if (!ids.add(id)) {
                    problems.add(where + ": this id appears twice.");
                } else if (outcome == null) {
                    problems.add(where + ": both ratings must be whole numbers from 1 to 5.");
                } else if (outcome == Outcome.BETTER) {
                    problems.add(where + ": the rating went up, so there is no question for the AI.");
                } else {
                    cases.add(new Case(id, new ItemFacts(row.get("room"), row.get("item"), row.get("age_at_move_in"),
                            in, row.get("move_in_note"), out, row.get("move_out_note")), outcome == Outcome.SAME));
                }
            }
            if (!problems.isEmpty()) {
                throw new EvaluationException("The file has problems, so nothing was sent:\n- " + String.join("\n- ", problems));
            }
            if (cases.isEmpty()) {
                throw new EvaluationException("The file has no cases.");
            }
            return new CaseFile(List.copyOf(cases), header.stream().filter(c -> !COLUMNS.contains(c)).toList());
        } catch (IllegalArgumentException | java.io.UncheckedIOException e) {
            throw new EvaluationException("The file can't be read as CSV: " + e.getMessage());
        }
    }

    private static String text(Path file) throws IOException {
        if (!Files.isRegularFile(file)) {
            throw new EvaluationException("There is no file at " + file.toAbsolutePath());
        }
        try {
            String text = StandardCharsets.UTF_8.newDecoder().decode(ByteBuffer.wrap(Files.readAllBytes(file))).toString();
            return text.startsWith("\uFEFF") ? text.substring(1) : text;
        } catch (CharacterCodingException e) {
            throw new EvaluationException("The file isn't UTF-8 text. In Excel, save it as \"CSV UTF-8\".");
        }
    }

    private static Integer rating(String value) {
        return value.matches("[1-5]") ? Integer.valueOf(value) : null;
    }
}
