package app.turncheck.ai.photo;

import java.util.List;

/** The model's answer, read strictly from its JSON but not yet checked. */
record PhotoAnswer(String view, List<Finding> findings) {
}
