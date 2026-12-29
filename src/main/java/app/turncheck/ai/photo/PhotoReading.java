package app.turncheck.ai.photo;

import app.turncheck.ai.Reading.Attempt;

import java.util.List;

/**
 * One of the two independent readings of an item's photos, with every answer that was given on the way.
 *
 * @param message plain explanation when the reading gave no usable answer
 */
public record PhotoReading(int number, Status status, View view, List<Finding> findings, String message,
                           List<Attempt> attempts) {

    public enum Status {
        /** An answer that passed every check. It may have no findings. */
        OK,
        /** Both answers broke a check. */
        REJECTED,
        /** The service failed, so this reading never happened. */
        FAILED
    }
}
