package app.turncheck.inspection;

import app.turncheck.ai.Label;
import app.turncheck.ai.Reading;
import app.turncheck.ai.Reading.AttemptOutcome;
import app.turncheck.ai.SuggestionChecks.Failure;
import app.turncheck.ai.SuggestionResult;
import app.turncheck.ai.SuggestionResult.Status;
import app.turncheck.ai.photo.Box;
import app.turncheck.ai.photo.Finding;
import app.turncheck.ai.photo.PhotoReading;
import app.turncheck.ai.photo.PhotoResult;
import app.turncheck.ai.photo.View;
import app.turncheck.inspection.InspectionView.Decision;
import app.turncheck.inspection.InspectionView.FindingState;
import app.turncheck.inspection.InspectionView.LoggedAttempt;
import app.turncheck.inspection.InspectionView.LoggedTask;
import app.turncheck.inspection.InspectionView.Photo;
import app.turncheck.inspection.InspectionView.PhotoCheck;
import app.turncheck.inspection.InspectionView.PhotoFinding;
import app.turncheck.inspection.InspectionView.ReadingView;
import app.turncheck.inspection.InspectionView.Suggestion;
import app.turncheck.inspection.Item.EntryStatus;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.jdbc.support.GeneratedKeyHolder;
import org.springframework.stereotype.Repository;
import tools.jackson.core.type.TypeReference;
import tools.jackson.databind.json.JsonMapper;

import java.sql.ResultSet;
import java.sql.SQLException;
import java.time.LocalDate;
import java.time.OffsetDateTime;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;

/** All SQL in one place. */
@Repository
class InspectionStore {

    record Header(String property, LocalDate moveInDate, LocalDate moveOutDate, String sourceFile,
                  OffsetDateTime finalizedAt) {
    }

    enum Phase { MOVE_IN, MOVE_OUT }

    private static final JsonMapper JSON = JsonMapper.builder().build();
    private final JdbcClient db;
    private final StandInPhotos standIns;

    InspectionStore(JdbcClient db, StandInPhotos standIns) {
        this.db = db;
        this.standIns = standIns;
    }

    // ---- inspection ----

    Optional<Header> header() {
        return db.sql("select * from inspection where id = 1").query((rs, n) -> new Header(rs.getString("property"),
                rs.getObject("move_in_date", LocalDate.class), rs.getObject("move_out_date", LocalDate.class),
                rs.getString("source_file"), rs.getObject("finalized_at", OffsetDateTime.class))).optional();
    }

    void replaceAll(MoveInRecord record, String sourceFile) {
        db.sql("delete from decision").update();
        db.sql("delete from item").update();
        db.sql("delete from inspection").update();
        db.sql("insert into inspection (id, property, move_in_date, move_out_date, source_file, imported_at) values (1, ?, ?, ?, ?, ?)")
                .params(record.property(), record.moveInDate(), record.moveOutDate(), sourceFile, OffsetDateTime.now())
                .update();
        Map<String, Integer> rooms = new HashMap<>();
        for (MoveInRecord.Row row : record.rows()) {
            int order = rooms.computeIfAbsent(row.room(), r -> rooms.size());
            insertItem(row.number(), row.room(), order, row.name(), row.age(), row.rating(), row.note(), false);
        }
    }

    void setFinalized(OffsetDateTime at) {
        db.sql("update inspection set finalized_at = ? where id = 1").param(1, at).update();
    }

    // ---- items ----

    List<Item> items() {
        return db.sql("select * from item order by room_order, number").query(InspectionStore::item).list();
    }

    Optional<Item> item(long id) {
        return db.sql("select * from item where id = ?").param(id).query(InspectionStore::item).optional();
    }

    long insertItem(int number, String room, int roomOrder, String name, String age, Integer rating, String note,
                    boolean addedByHand) {
        GeneratedKeyHolder key = new GeneratedKeyHolder();
        db.sql("""
                insert into item (number, room, room_order, name, age, in_rating, in_note, added_by_hand)
                values (?, ?, ?, ?, ?, ?, ?, ?)""")
                .params(params(number, room, roomOrder, name, age, rating, note, addedByHand)).update(key, "id");
        return key.getKey().longValue();
    }

    void saveMoveOut(long id, EntryStatus status, Integer rating, String note, boolean noteFromPhotoCheck) {
        db.sql("""
                update item set out_status = ?, out_rating = ?, out_note = ?, out_note_from_photo_check = ?, out_saved_at = ?
                where id = ?""")
                .params(params(status.name(), rating, note, noteFromPhotoCheck, OffsetDateTime.now(), id)).update();
    }

    private static Item item(ResultSet rs, int n) throws SQLException {
        return new Item(rs.getLong("id"), rs.getInt("number"), rs.getString("room"), rs.getInt("room_order"),
                rs.getString("name"), rs.getString("age"), rs.getObject("in_rating", Integer.class),
                rs.getString("in_note"), EntryStatus.valueOf(rs.getString("out_status")),
                rs.getObject("out_rating", Integer.class), rs.getString("out_note"),
                rs.getObject("out_saved_at", OffsetDateTime.class), rs.getBoolean("added_by_hand"),
                rs.getBoolean("out_note_from_photo_check"));
    }

    // ---- photos ----

    /** @param standInFile the name of the demo photo this is, or null */
    void insertPhoto(long itemId, Phase phase, PhotoStore.Stored photo, String standInFile) {
        db.sql("insert into photo (id, item_id, phase, width, height, stand_in_file, created_at) values (?, ?, ?, ?, ?, ?, ?)")
                .params(photo.id(), itemId, phase.name(), photo.width(), photo.height(), standInFile, OffsetDateTime.now())
                .update();
    }

    Map<Long, List<Photo>> photos(Phase phase) {
        Map<Long, List<Photo>> byItem = new HashMap<>();
        db.sql("select * from photo where phase = ? order by created_at").param(phase.name()).query(rs -> {
            byItem.computeIfAbsent(rs.getLong("item_id"), k -> new ArrayList<>())
                    .add(new Photo(rs.getString("id"), rs.getInt("width"), rs.getInt("height"),
                            standIns.credit(rs.getString("stand_in_file"))));
        });
        return byItem;
    }

    List<String> photoIds() {
        return db.sql("select id from photo").query(String.class).list();
    }

    boolean photoExists(String id) {
        return db.sql("select count(*) from photo where id = ?").param(id).query(Integer.class).single() > 0;
    }

    long itemOfPhoto(String id) {
        return db.sql("select item_id from photo where id = ?").param(id).query(Long.class).single();
    }

    void deletePhoto(String id) {
        db.sql("delete from photo where id = ?").param(id).update();
    }

    // ---- suggestions ----

    void clearSuggestionAndDecision(long itemId) {
        db.sql("update suggestion set active = false where item_id = ?").param(itemId).update();
        db.sql("update decision set active = false where item_id = ?").param(itemId).update();
    }

    void insertSuggestion(long itemId, String fingerprint, SuggestionResult result, boolean active) {
        if (active) {
            db.sql("update suggestion set active = false where item_id = ?").param(itemId).update();
        }
        GeneratedKeyHolder key = new GeneratedKeyHolder();
        OffsetDateTime now = OffsetDateTime.now();
        db.sql("""
                insert into suggestion (item_id, fingerprint, job, status, label, message, model, prompt_version, active, created_at)
                values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)""")
                .params(params(itemId, fingerprint, result.job().name(), result.status().name(), name(result.label()),
                        result.message(), result.model(), result.promptVersion(), active, now))
                .update(key, "id");
        for (Reading reading : result.readings()) {
            insertReading(key.getKey().longValue(), reading);
        }
    }

    private void insertReading(long suggestionId, Reading reading) {
        GeneratedKeyHolder key = new GeneratedKeyHolder();
        db.sql("""
                insert into reading (suggestion_id, number, status, label, reason, quotes, message, model)
                values (?, ?, ?, ?, ?, ?, ?, ?)""")
                .params(params(suggestionId, reading.number(), reading.status().name(), name(reading.label()),
                        reading.reason(), JSON.writeValueAsString(reading.quotes()), reading.message(), reading.model()))
                .update(key, "id");
        for (Reading.Attempt attempt : reading.attempts()) {
            db.sql("""
                    insert into ai_attempt (reading_id, number, outcome, raw_output, stop_reason, model, failures)
                    values (?, ?, ?, ?, ?, ?, ?)""")
                    .params(params(key.getKey().longValue(), attempt.number(), attempt.outcome().name(), attempt.rawOutput(),
                            attempt.stopReason(), attempt.model(), JSON.writeValueAsString(attempt.failures())))
                    .update();
        }
    }

    Map<Long, Suggestion> activeSuggestions() {
        Map<Long, List<ReadingView>> readings = new HashMap<>();
        db.sql("""
                select r.*, (select count(*) from ai_attempt a where a.reading_id = r.id and a.outcome = 'REJECTED') rejected
                from reading r join suggestion s on s.id = r.suggestion_id where s.active order by r.number""").query(rs -> {
            readings.computeIfAbsent(rs.getLong("suggestion_id"), k -> new ArrayList<>()).add(new ReadingView(
                    rs.getInt("number"), Reading.Status.valueOf(rs.getString("status")), label(rs), rs.getString("reason"),
                    JSON.readValue(rs.getString("quotes"), new TypeReference<List<String>>() { }),
                    rs.getString("message"), rs.getInt("rejected")));
        });
        Map<Long, Suggestion> byItem = new HashMap<>();
        db.sql("select * from suggestion where active").query(rs -> {
            byItem.put(rs.getLong("item_id"), new Suggestion(rs.getLong("id"), Status.valueOf(rs.getString("status")),
                    label(rs), rs.getString("message"), rs.getString("model"),
                    rs.getObject("created_at", OffsetDateTime.class), readings.getOrDefault(rs.getLong("id"), List.of())));
        });
        return byItem;
    }

    /** Every answer of both AI tasks, the latest first. */
    List<LoggedAttempt> attempts() {
        return db.sql("""
                select 'LABEL' task, a.id, r.number reading, a.number, a.outcome, a.raw_output, a.stop_reason, a.model,
                       a.failures, s.created_at, s.active, i.number item_number, i.room, i.name
                from ai_attempt a join reading r on r.id = a.reading_id
                join suggestion s on s.id = r.suggestion_id join item i on i.id = s.item_id
                union all
                select 'PHOTO_CHECK', a.id, a.reading, a.number, a.outcome, a.raw_output, a.stop_reason, a.model,
                       a.failures, c.created_at, c.active, i.number, i.room, i.name
                from photo_check_attempt a join photo_check c on c.id = a.photo_check_id join item i on i.id = c.item_id
                order by created_at desc, id desc""").query((rs, n) -> new LoggedAttempt(LoggedTask.valueOf(rs.getString("task")),
                rs.getLong("id"), rs.getInt("item_number"), rs.getString("room"), rs.getString("name"),
                rs.getInt("reading"), rs.getInt("number"),
                AttemptOutcome.valueOf(rs.getString("outcome")), rs.getString("raw_output"), rs.getString("stop_reason"),
                rs.getString("model"), JSON.readValue(rs.getString("failures"), new TypeReference<List<Failure>>() { }),
                rs.getObject("created_at", OffsetDateTime.class), rs.getBoolean("active"))).list();
    }

    // ---- photo checks ----

    void clearPhotoCheck(long itemId) {
        db.sql("update photo_check set active = false where item_id = ?").param(itemId).update();
    }

    /** @param photoIds the move-out photos that were sent, in that order */
    void insertPhotoCheck(long itemId, List<String> photoIds, PhotoResult result, boolean active) {
        if (active) {
            clearPhotoCheck(itemId);
        }
        GeneratedKeyHolder key = new GeneratedKeyHolder();
        db.sql("""
                insert into photo_check (item_id, status, photo_view, message, prompt_version, active, created_at)
                values (?, ?, ?, ?, ?, ?, ?)""")
                .params(params(itemId, result.status().name(), result.view() == null ? null : result.view().name(),
                        result.message(), result.promptVersion(), active, OffsetDateTime.now()))
                .update(key, "id");
        long checkId = key.getKey().longValue();
        int number = 1;
        for (PhotoResult.Merged merged : result.findings()) {
            Finding f = merged.finding();
            db.sql("""
                    insert into photo_finding (photo_check_id, number, photo_id, x, y, w, h, seen, to_check, note_quote, readings, state)
                    values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)""")
                    .params(params(checkId, number++, photoIds.get(f.photo()), f.box().x(), f.box().y(), f.box().w(), f.box().h(),
                            f.seen(), f.check(), f.noteQuote(), merged.readings(), FindingState.OPEN.name())).update();
        }
        for (PhotoReading reading : result.readings()) {
            for (Reading.Attempt a : reading.attempts()) {
                db.sql("""
                        insert into photo_check_attempt (photo_check_id, reading, number, outcome, raw_output, stop_reason, model, failures)
                        values (?, ?, ?, ?, ?, ?, ?, ?)""")
                        .params(params(checkId, reading.number(), a.number(), a.outcome().name(), a.rawOutput(), a.stopReason(),
                                a.model(), JSON.writeValueAsString(a.failures()))).update();
            }
        }
    }

    Map<Long, PhotoCheck> activePhotoChecks() {
        Map<Long, List<PhotoFinding>> findings = new HashMap<>();
        db.sql("select f.* from photo_finding f join photo_check c on c.id = f.photo_check_id where c.active order by f.number")
                .query(rs -> {
                    findings.computeIfAbsent(rs.getLong("photo_check_id"), k -> new ArrayList<>()).add(new PhotoFinding(
                            rs.getLong("id"), rs.getInt("number"), rs.getString("photo_id"),
                            new Box(rs.getDouble("x"), rs.getDouble("y"), rs.getDouble("w"), rs.getDouble("h")),
                            rs.getString("seen"), rs.getString("to_check"), rs.getString("note_quote"), rs.getInt("readings"),
                            FindingState.valueOf(rs.getString("state"))));
                });
        Map<Long, PhotoCheck> byItem = new HashMap<>();
        db.sql("select * from photo_check where active").query(rs -> {
            String view = rs.getString("photo_view");
            byItem.put(rs.getLong("item_id"), new PhotoCheck(PhotoResult.Status.valueOf(rs.getString("status")),
                    view == null ? null : View.valueOf(view), rs.getString("message"),
                    rs.getObject("created_at", OffsetDateTime.class), findings.getOrDefault(rs.getLong("id"), List.of())));
        });
        return byItem;
    }

    /** @return false when it is not an open finding of this item's current check */
    boolean settleFinding(long itemId, long findingId, FindingState state) {
        return db.sql("""
                update photo_finding set state = ? where id = ? and state = 'OPEN'
                and photo_check_id in (select id from photo_check where item_id = ? and active)""")
                .params(state.name(), findingId, itemId).update() > 0;
    }

    // ---- decisions ----

    void insertDecision(long itemId, Suggestion suggestion, FinalLabel label, String note) {
        db.sql("update decision set active = false where item_id = ?").param(itemId).update();
        db.sql("""
                insert into decision (item_id, suggestion_id, ai_label, final_label, note, active, decided_at)
                values (?, ?, ?, ?, ?, true, ?)""")
                .params(params(itemId, suggestion == null ? null : suggestion.id(),
                        suggestion == null ? null : name(suggestion.label()),
                        label.name(), note, OffsetDateTime.now())).update();
    }

    void clearDecision(long itemId) {
        db.sql("update decision set active = false where item_id = ?").param(itemId).update();
    }

    Map<Long, Decision> activeDecisions() {
        Map<Long, Decision> byItem = new HashMap<>();
        db.sql("""
                select d.*, s.status ai_status from decision d
                left join suggestion s on s.id = d.suggestion_id where d.active""").query(rs -> {
            String aiLabel = rs.getString("ai_label");
            String aiStatus = rs.getString("ai_status");
            byItem.put(rs.getLong("item_id"), new Decision(FinalLabel.valueOf(rs.getString("final_label")),
                    aiLabel == null ? null : Label.valueOf(aiLabel), aiStatus == null ? null : Status.valueOf(aiStatus),
                    rs.getString("note"), rs.getObject("decided_at", OffsetDateTime.class)));
        });
        return byItem;
    }

    private static String name(Label label) {
        return label == null ? null : label.name();
    }

    private static Label label(ResultSet rs) throws SQLException {
        String label = rs.getString("label");
        return label == null ? null : Label.valueOf(label);
    }

    /** Unlike List.of, allows null values. */
    private static List<Object> params(Object... values) {
        List<Object> list = new ArrayList<>(values.length);
        for (Object value : values) {
            list.add(value);
        }
        return list;
    }
}
