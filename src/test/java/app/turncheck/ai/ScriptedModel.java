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
    /** What was asked about photos, by reading. The two readings run at the same time, so each has its own answers. */
    public final Map<Integer, List<List<Part>>> photoQuestions = new java.util.concurrent.ConcurrentHashMap<>();
    private final Map<Integer, Deque<Object>> photoReplies = Map.of(1, new ArrayDeque<>(), 2, new ArrayDeque<>());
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

    public ScriptedModel photoAnswer(int reading, String json) {
        photoReplies.get(reading).add(new Reply(json, "end_turn", "scripted"));
        return this;
    }

    public ScriptedModel photoFail(int reading, String message) {
        photoReplies.get(reading).add(new ModelCallException(message, null));
        return this;
    }

    @Override
    public synchronized Reply askAboutPhotos(String system, List<Part> question, Map<String, Object> schema)
            throws ModelCallException {
        boolean second = question.stream().anyMatch(p -> p instanceof Text text && text.text().contains("<record>"));
        int reading = second ? 2 : 1;
        photoQuestions.computeIfAbsent(reading, r -> new ArrayList<>()).add(question);
        Object next = photoReplies.get(reading).remove();
        if (next instanceof ModelCallException e) {
            throw e;
        }
        return (Reply) next;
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
