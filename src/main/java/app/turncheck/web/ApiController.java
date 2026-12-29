package app.turncheck.web;

import app.turncheck.inspection.FinalLabel;
import app.turncheck.inspection.InspectionService;
import app.turncheck.inspection.InspectionView;
import app.turncheck.inspection.InspectionView.LoggedAttempt;
import app.turncheck.inspection.PhotoCheckRunner;
import app.turncheck.inspection.SuggestionRunner;
import org.springframework.http.CacheControl;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.multipart.MultipartFile;

import java.io.IOException;
import java.time.Duration;
import java.util.List;

/** Every change answers with the whole updated inspection, so the screens never drift from what is saved. */
@RestController
@RequestMapping("/api")
class ApiController {

    record NewItem(String room, String name, String age, Integer rating, String note) {
    }

    /** @param addedFindings findings of the photo check whose words are in this note; may be left out */
    record MoveOutEntry(Integer rating, String note, boolean couldNotCheck, List<Long> addedFindings) {
    }

    record DecisionRequest(FinalLabel label, String note) {
    }

    enum PhotoDate { MOVE_IN, MOVE_OUT }

    private final InspectionService inspection;
    private final SuggestionRunner runner;
    private final PhotoCheckRunner photoRunner;

    ApiController(InspectionService inspection, SuggestionRunner runner, PhotoCheckRunner photoRunner) {
        this.inspection = inspection;
        this.runner = runner;
        this.photoRunner = photoRunner;
    }

    @GetMapping("/inspection")
    InspectionView inspection() {
        return inspection.view();
    }

    @PostMapping("/inspection/move-in")
    InspectionView importMoveIn(@RequestParam MultipartFile file, @RequestParam(defaultValue = "false") boolean replace)
            throws IOException {
        return inspection.importMoveIn(file.getInputStream(), file.getOriginalFilename(), replace);
    }

    @PostMapping("/items")
    @ResponseStatus(HttpStatus.CREATED)
    InspectionView addItem(@RequestBody NewItem item) {
        return inspection.addItem(item.room(), item.name(), item.age(), item.rating(), item.note());
    }

    @PutMapping("/items/{id}/move-out")
    InspectionView saveMoveOut(@PathVariable long id, @RequestBody MoveOutEntry entry) {
        return inspection.saveMoveOut(id, entry.rating(), entry.note(), entry.couldNotCheck(),
                entry.addedFindings() == null ? List.of() : entry.addedFindings());
    }

    @PostMapping("/items/{id}/photos")
    @ResponseStatus(HttpStatus.CREATED)
    InspectionView addPhoto(@PathVariable long id, @RequestParam PhotoDate date, @RequestParam MultipartFile file)
            throws IOException {
        return inspection.addPhoto(id, date == PhotoDate.MOVE_IN, file.getBytes());
    }

    @GetMapping("/photos/{id}")
    ResponseEntity<byte[]> photo(@PathVariable String id) {
        return ResponseEntity.ok().contentType(MediaType.IMAGE_JPEG)
                .cacheControl(CacheControl.maxAge(Duration.ofDays(30)).cachePrivate().immutable())
                .body(inspection.photo(id));
    }

    @DeleteMapping("/photos/{id}")
    InspectionView deletePhoto(@PathVariable String id) {
        return inspection.deletePhoto(id);
    }

    @PostMapping("/suggestions")
    @ResponseStatus(HttpStatus.ACCEPTED)
    InspectionView suggestAll() {
        runner.startAll();
        return inspection.view();
    }

    @PostMapping("/items/{id}/suggestion")
    @ResponseStatus(HttpStatus.ACCEPTED)
    InspectionView suggestOne(@PathVariable long id) {
        runner.startOne(id);
        return inspection.view();
    }

    @PostMapping("/photo-checks")
    @ResponseStatus(HttpStatus.ACCEPTED)
    InspectionView checkAllPhotos() {
        photoRunner.startAll();
        return inspection.view();
    }

    @PostMapping("/items/{id}/photo-check")
    @ResponseStatus(HttpStatus.ACCEPTED)
    InspectionView checkPhotos(@PathVariable long id) {
        photoRunner.startOne(id);
        return inspection.view();
    }

    @PostMapping("/items/{id}/findings/{finding}/close")
    InspectionView closeFinding(@PathVariable long id, @PathVariable long finding) {
        return inspection.closeFinding(id, finding);
    }

    @GetMapping("/ai-log")
    List<LoggedAttempt> log() {
        return inspection.attempts();
    }

    @PutMapping("/items/{id}/decision")
    InspectionView decide(@PathVariable long id, @RequestBody DecisionRequest decision) {
        return inspection.decide(id, decision.label(), decision.note());
    }

    @DeleteMapping("/items/{id}/decision")
    InspectionView undoDecision(@PathVariable long id) {
        return inspection.undoDecision(id);
    }

    @PostMapping("/report/finalize")
    InspectionView finalizeReport() {
        return inspection.finalizeReport();
    }

    @PostMapping("/report/reopen")
    InspectionView reopen() {
        return inspection.reopen();
    }
}
