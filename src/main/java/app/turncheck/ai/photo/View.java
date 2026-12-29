package app.turncheck.ai.photo;

import java.util.Arrays;
import java.util.Optional;

/** Whether the photos can show what is new. */
public enum View {
    SAME_SPOT("same_spot"),
    DIFFERENT_SPOT("different_spot"),
    NO_MOVE_IN_PHOTO("no_move_in_photo");

    private final String wire;

    View(String wire) {
        this.wire = wire;
    }

    public String wire() {
        return wire;
    }

    static Optional<View> fromWire(String value) {
        return Arrays.stream(values()).filter(v -> v.wire.equals(value)).findFirst();
    }
}
