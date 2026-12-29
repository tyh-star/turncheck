package app.turncheck.inspection;

import org.springframework.stereotype.Component;

/** How far the current round of suggestions is. */
@Component
class SuggestionProgress {

    private int total;
    private int done;

    synchronized void add(int count) {
        if (done == total) {
            done = 0;
            total = 0;
        }
        total += count;
    }

    synchronized void finishOne() {
        done++;
    }

    synchronized boolean running() {
        return done < total;
    }

    synchronized int done() {
        return done;
    }

    synchronized int total() {
        return total;
    }
}
