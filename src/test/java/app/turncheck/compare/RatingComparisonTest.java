package app.turncheck.compare;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.junit.jupiter.params.provider.ValueSource;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

class RatingComparisonTest {

    @ParameterizedTest
    @CsvSource({"5,4,WORSE", "5,1,WORSE", "2,1,WORSE", "2,5,BETTER", "1,2,BETTER", "3,3,SAME", "1,1,SAME", "5,5,SAME"})
    void comparesTwoRatings(int moveIn, int moveOut, Outcome expected) {
        assertEquals(expected, RatingComparison.compare(moveIn, moveOut));
    }

    @ParameterizedTest
    @CsvSource(value = {"NULL,3", "3,NULL", "NULL,NULL", "NULL,1"}, nullValues = "NULL")
    void aMissingRatingIsNeverGuessed(Integer moveIn, Integer moveOut) {
        assertEquals(Outcome.CANNOT_COMPARE, RatingComparison.compare(moveIn, moveOut));
    }

    @ParameterizedTest
    @ValueSource(ints = {0, 6, -1, 50})
    void rejectsRatingsOffTheScale(int rating) {
        assertThrows(IllegalArgumentException.class, () -> RatingComparison.compare(rating, 3));
        assertThrows(IllegalArgumentException.class, () -> RatingComparison.compare(3, rating));
        assertThrows(IllegalArgumentException.class, () -> RatingComparison.compare(null, rating));
    }

    @Test
    void onlyRatingOneIsUnsafe() {
        assertTrue(RatingComparison.isUnsafe(1));
        assertFalse(RatingComparison.isUnsafe(2));
        assertFalse(RatingComparison.isUnsafe(null));
    }
}
