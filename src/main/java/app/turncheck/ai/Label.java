package app.turncheck.ai;

import java.util.Arrays;
import java.util.Optional;

/** The three labels defined in the workbook's first tab. */
public enum Label {
    NORMAL_WEAR("normal_wear"),
    DAMAGE("damage"),
    MAINTENANCE("maintenance");

    private final String wire;

    Label(String wire) {
        this.wire = wire;
    }

    public String wire() {
        return wire;
    }

    public static Optional<Label> fromWire(String value) {
        return Arrays.stream(values()).filter(l -> l.wire.equals(value)).findFirst();
    }
}
