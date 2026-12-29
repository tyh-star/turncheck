package app.turncheck.ai.photo;

/** A photo as it is stored and sent: a JPEG without metadata, and its size in pixels. */
public record PhotoFile(byte[] jpeg, int width, int height) {
}
