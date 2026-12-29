package app.turncheck.ai;

import java.util.ArrayDeque;
import java.util.ArrayList;
import java.util.Deque;
import java.util.List;
import java.util.Map;

/** Test double: answers with prepared text, in order. It exists only in the test sources. */
public class ScriptedModel implements LabelModel {

    public final List<String> questions = new ArrayList<>();
    public final List<String> systems = new ArrayList<>();
    private final Deque<Object> replies = new ArrayDeque<>();
    public volatile boolean available = true;

    public ScriptedModel answer(String json) {
        replies.add(new Reply(json, "end_turn", "scripted"));
        return this;
    }

    public ScriptedModel stop(String json, String stopReason) {
        replies.add(new Reply(json, stopReason, "scripted"));
        return this;
    }

    public ScriptedModel fail(String message) {
        replies.add(new ModelCallException(message, null));
        return this;
    }

    @Override
    public boolean available() {
        return available;
    }

    @Override
    public String modelId() {
        return "scripted";
    }

    @Override
    public synchronized Reply ask(String system, String user, Map<String, Object> schema) throws ModelCallException {
        systems.add(system);
        questions.add(user);
        Object next = replies.remove();
        if (next instanceof ModelCallException e) {
            throw e;
        }
        return (Reply) next;
    }
}
