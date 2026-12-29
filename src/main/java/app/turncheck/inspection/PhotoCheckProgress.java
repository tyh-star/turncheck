package app.turncheck.inspection;

import org.springframework.stereotype.Component;

import java.util.HashSet;
import java.util.Set;

/** Which items' photos are being checked right now. */
@Component
class PhotoCheckProgress {

    private final Set<Long> open = new HashSet<>();
    private int total;

    /** @return false when this item is already being checked */
    synchronized boolean start(long itemId) {
        if (open.isEmpty()) {
            total = 0;
        }
        boolean fresh = open.add(itemId);
        total += fresh ? 1 : 0;
        return fresh;
    }

    synchronized void finish(long itemId) {
        open.remove(itemId);
    }

    synchronized Set<Long> open() {
        return Set.copyOf(open);
    }

    synchronized int total() {
        return total;
    }
}
