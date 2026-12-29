package app.turncheck.ai.photo;

import java.util.ArrayList;
import java.util.List;

/**
 * What the two readings add up to.
 *
 * @param view    what the usable readings say about the photos; null when they disagree or there is none
 * @param message plain explanation when a reading is missing
 */
public record PhotoResult(Status status, View view, String message, List<Merged> findings,
                          List<PhotoReading> readings, String model, String promptVersion) {

    public static final int MOST_SHOWN = 3;

    public enum Status {
        BOTH_READINGS,
        /** One reading failed or was rejected. The other one is still worth showing. */
        ONE_READING,
        /** No usable reading. Nothing is known about the photos. */
        FAILED
    }

    /** @param readings how many readings saw it: 1 or 2 */
    public record Merged(Finding finding, int readings) {
    }

    static PhotoResult of(List<PhotoReading> readings, String model, String promptVersion) {
        List<PhotoReading> usable = readings.stream().filter(r -> r.status() == PhotoReading.Status.OK).toList();
        PhotoReading missing = readings.stream().filter(r -> r.status() != PhotoReading.Status.OK).findFirst().orElse(null);
        Status status = usable.isEmpty() ? Status.FAILED : missing != null ? Status.ONE_READING : Status.BOTH_READINGS;
        View view = usable.stream().map(PhotoReading::view).distinct().count() == 1 ? usable.getFirst().view() : null;
        return new PhotoResult(status, view, missing == null ? null : missing.message(),
                merge(usable.stream().map(PhotoReading::findings).toList(), view == null), List.copyOf(readings), model, promptVersion);
    }

    public static PhotoResult failed(String message, String model) {
        return new PhotoResult(Status.FAILED, null, message, List.of(), List.of(), model, PhotoPrompts.VERSION);
    }

    /**
     * What both readings saw comes first. The rest follows in the order of importance the readings gave.
     *
     * @param viewsDiffer only one reading says the photos show the same spot, so its words about what is new are not used
     */
    private static List<Merged> merge(List<List<Finding>> readings, boolean viewsDiffer) {
        List<Merged> both = new ArrayList<>();
        List<List<Finding>> alone = new ArrayList<>(readings.stream().map(ArrayList::new).toList());
        if (readings.size() == 2) {
            for (Finding first : readings.get(0)) {
                Finding second = alone.get(1).stream().filter(first::matches).findFirst().orElse(null);
                if (second != null) {
                    alone.get(0).remove(first);
                    alone.get(1).remove(second);
                    String quote = first.noteQuote() != null ? first.noteQuote() : second.noteQuote();
                    Finding words = viewsDiffer && PhotoChecks.callsSomethingNew(first) ? second : first;
                    both.add(new Merged(new Finding(first.photo(), first.box(), words.seen(), words.check(), quote), 2));
                }
            }
        }
        if (viewsDiffer) {
            alone.forEach(reading -> reading.removeIf(PhotoChecks::callsSomethingNew));
        }
        for (int rank = 0; rank < MOST_SHOWN; rank++) {
            for (List<Finding> reading : alone) {
                if (rank < reading.size()) {
                    both.add(new Merged(reading.get(rank), 1));
                }
            }
        }
        return List.copyOf(both.subList(0, Math.min(MOST_SHOWN, both.size())));
    }
}
