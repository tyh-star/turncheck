package app.turncheck.eval;

/** Stops an evaluation run. The message is written for the person who started it. */
class EvaluationException extends RuntimeException {

    EvaluationException(String message) {
        super(message);
    }
}
