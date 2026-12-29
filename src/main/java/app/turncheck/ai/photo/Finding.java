package app.turncheck.ai.photo;

/**
 * One place worth a closer look.
 *
 * @param photo     which of the sent move-out photos it is on, counted from 0
 * @param seen      what is visible
 * @param check     what to look at in person
 * @param noteQuote words from the move-out note that already mention it, or null
 */
public record Finding(int photo, Box box, String seen, String check, String noteQuote) {

    boolean matches(Finding other) {
        return photo == other.photo && box.matches(other.box);
    }
}
