package app.turncheck.ai.photo;

import com.fasterxml.jackson.annotation.JsonPropertyOrder;

/** A place on a photo, as fractions of its width and height. */
@JsonPropertyOrder({"x", "y", "w", "h"})
public record Box(double x, double y, double w, double h) {

    private static final double ROUNDING = 1e-9;

    /** The model answers in pixels, because it places boxes much better that way than with fractions. */
    static Box ofPixels(double x1, double y1, double x2, double y2, PhotoFile photo) {
        double left = round(x1 / photo.width());
        double top = round(y1 / photo.height());
        return new Box(left, top, round(round(x2 / photo.width()) - left), round(round(y2 / photo.height()) - top));
    }

    boolean insidePhoto() {
        return x >= 0 && y >= 0 && w > 0 && h > 0 && x + w <= 1 + ROUNDING && y + h <= 1 + ROUNDING;
    }

    double area() {
        return w * h;
    }

    /** Two boxes mean the same place when the centre of one is inside the other. */
    boolean matches(Box other) {
        return holdsCentreOf(other) || other.holdsCentreOf(this);
    }

    private boolean holdsCentreOf(Box other) {
        double centreX = other.x + other.w / 2;
        double centreY = other.y + other.h / 2;
        return centreX >= x && centreX <= x + w && centreY >= y && centreY <= y + h;
    }

    private static double round(double value) {
        return Math.round(value * 10_000) / 10_000.0;
    }
}
