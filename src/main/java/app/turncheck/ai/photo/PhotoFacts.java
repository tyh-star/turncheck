package app.turncheck.ai.photo;

import java.util.List;

/**
 * Everything the AI gets for a photo check, and nothing else. The ratings are left out on purpose:
 * a low rating would invite the AI to find something.
 */
public record PhotoFacts(String room, String item, String moveInNote, String moveOutNote,
                         List<PhotoFile> moveInPhotos, List<PhotoFile> moveOutPhotos) {

    public static final int PHOTOS_PER_DATE = 2;

    public PhotoFacts {
        room = room == null ? "" : room.strip();
        item = item == null ? "" : item.strip();
        moveInNote = moveInNote == null ? "" : moveInNote.strip();
        moveOutNote = moveOutNote == null ? "" : moveOutNote.strip();
        moveInPhotos = first(moveInPhotos);
        moveOutPhotos = first(moveOutPhotos);
        if (moveOutPhotos.isEmpty()) {
            throw new IllegalArgumentException("A photo check needs a move-out photo.");
        }
    }

    /** The photos of one date that are sent. */
    public static <T> List<T> first(List<T> photos) {
        return List.copyOf(photos.subList(0, Math.min(PHOTOS_PER_DATE, photos.size())));
    }
}
