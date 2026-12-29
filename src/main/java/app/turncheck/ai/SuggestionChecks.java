package app.turncheck.ai;

import java.math.BigDecimal;
import java.util.ArrayList;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * The server-side checks every AI answer must pass before a person sees it.
 * Each failure is a sentence that can be logged, shown and sent back to the model for its one retry.
 */
public final class SuggestionChecks {

    /** @param check short name of the rule that failed: "label", "quote", "number" or "responsibility" */
    public record Failure(String check, String detail) {
    }

    private static final Pattern DIGITS = Pattern.compile("\\d+(?:[.,]\\d+)*");
    private static final Pattern WORD = Pattern.compile("\\p{L}+");
    private static final Pattern RATING_TALK = Pattern.compile("\\b(?:rating|ratings|rated|score|scores|scored)\\b", Pattern.CASE_INSENSITIVE);
    /** "One" is left out: in English it is mostly a pronoun or an article, not a count. */
    private static final Map<String, Integer> NUMBER_WORDS = Map.ofEntries(
            Map.entry("zero", 0), Map.entry("two", 2), Map.entry("three", 3), Map.entry("four", 4),
            Map.entry("five", 5), Map.entry("six", 6), Map.entry("seven", 7), Map.entry("eight", 8),
            Map.entry("nine", 9), Map.entry("ten", 10), Map.entry("eleven", 11), Map.entry("twelve", 12),
            Map.entry("dozen", 12), Map.entry("thirteen", 13), Map.entry("fourteen", 14), Map.entry("fifteen", 15),
            Map.entry("sixteen", 16), Map.entry("seventeen", 17), Map.entry("eighteen", 18),
            Map.entry("nineteen", 19), Map.entry("twenty", 20), Map.entry("thirty", 30), Map.entry("forty", 40),
            Map.entry("fifty", 50), Map.entry("sixty", 60), Map.entry("seventy", 70), Map.entry("eighty", 80),
            Map.entry("ninety", 90), Map.entry("hundred", 100), Map.entry("thousand", 1000));

    /** Who pays, cost, or legal responsibility. "Landlord" and "tenant" alone are allowed: the label rules use them. */
    private static final Pattern RESPONSIBILITY = Pattern.compile(
            "\\b(?:pay|pays|paid|paying|payer|payable|payments?|costs?|costly|prices?|priced|expenses?|expensive"
                    + "|charge|charges|charged|charging|chargeable|bill|bills|billed|billing|invoices?|invoiced|fees?"
                    + "|deposits?|deduct\\w*|refund\\w*|reimburs\\w*|compensat\\w*|owe|owes|owed|owing|dollars?"
                    + "|liab\\w*|legal\\w*|illegal\\w*|law|laws|lawful\\w*|unlawful\\w*|lawsuits?|tribunal"
                    + "|small claims|negligen\\w*|responsib\\w*|at fault)\\b"
                    + "|['\u2019]s?\\s+fault\\b|[$\u20ac\u00a3]",
            Pattern.CASE_INSENSITIVE | Pattern.UNICODE_CASE);

    private SuggestionChecks() {
    }

    public static List<Failure> check(Job job, ItemFacts facts, ModelAnswer answer) {
        List<Failure> failures = new ArrayList<>();
        checkLabel(job, answer, failures);
        checkQuotes(facts, answer, failures);
        checkReason(facts, answer, failures);
        return List.copyOf(failures);
    }

    private static void checkLabel(Job job, ModelAnswer answer, List<Failure> failures) {
        boolean allowed = Label.fromWire(answer.label()).isPresent();
        if (job == Job.LABEL_WORSE_ITEM) {
            if (!allowed) {
                failures.add(new Failure("label", "The label \"" + answer.label()
                        + "\" is not one of: normal_wear, damage, maintenance."));
            }
            return;
        }
        if (ModelAnswer.NEW_ISSUE.equals(answer.finding())) {
            if (!allowed) {
                failures.add(new Failure("label", "The finding is new_issue, but the label \"" + answer.label()
                        + "\" is not one of: normal_wear, damage, maintenance."));
            }
        } else if (ModelAnswer.REPEATS_EXISTING.equals(answer.finding())) {
            if (!ModelAnswer.NO_LABEL.equals(answer.label())) {
                failures.add(new Failure("label", "The finding is repeats_existing, so the label must be none, not \""
                        + answer.label() + "\"."));
            }
        } else {
            failures.add(new Failure("label", "The finding \"" + answer.finding()
                    + "\" is not one of: new_issue, repeats_existing."));
        }
    }

    private static void checkQuotes(ItemFacts facts, ModelAnswer answer, List<Failure> failures) {
        if (answer.quotes().isEmpty()) {
            failures.add(new Failure("quote", "No words from the notes were quoted."));
            return;
        }
        boolean fromMoveOut = false;
        for (String quote : answer.quotes()) {
            boolean inMoveOut = containsPhrase(facts.moveOutNote(), quote);
            fromMoveOut |= inMoveOut;
            if (!inMoveOut && !containsPhrase(facts.moveInNote(), quote) && !containsPhrase(facts.ageAtMoveIn(), quote)) {
                failures.add(new Failure("quote", "The quoted words \"" + quote
                        + "\" do not appear in this item's notes or age."));
            }
        }
        if (!fromMoveOut) {
            failures.add(new Failure("quote", "None of the quoted words come from the move-out note."));
        }
    }

    private static void checkReason(ItemFacts facts, ModelAnswer answer, List<Failure> failures) {
        String reason = answer.reason();
        if (reason == null || reason.isBlank()) {
            failures.add(new Failure("reason", "The reason is empty."));
            return;
        }
        Set<BigDecimal> known = numbersIn(String.join(" | ", facts.room(), facts.item(), facts.ageAtMoveIn(),
                facts.moveInNote(), facts.moveOutNote()));
        if (RATING_TALK.matcher(reason).find()) {
            // A rating is only a source for a sentence about ratings. Otherwise "four dents" would pass
            // for an item that was merely rated 4.
            known.addAll(numbersIn(facts.moveInRating() + " | " + facts.moveOutRating()));
        }
        for (BigDecimal number : numbersIn(reason)) {
            if (!known.contains(number)) {
                failures.add(new Failure("number", "The reason uses the number " + number.toPlainString()
                        + ", which is not in this item's record."));
            }
        }
        Matcher matcher = RESPONSIBILITY.matcher(reason);
        Set<String> found = new LinkedHashSet<>();
        while (matcher.find()) {
            found.add(matcher.group().strip().toLowerCase(Locale.ROOT));
        }
        for (String term : found) {
            failures.add(new Failure("responsibility", "The reason mentions \"" + term
                    + "\". It must not discuss who pays, cost or legal responsibility."));
        }
    }

    /**
     * True only when the phrase is in the text letter for letter and lines up with whole words,
     * so "ark" is not accepted as evidence from "mark".
     */
    public static boolean containsPhrase(String text, String phrase) {
        if (text == null || phrase == null || phrase.isBlank() || !phrase.equals(phrase.strip())) {
            return false;
        }
        for (int at = text.indexOf(phrase); at >= 0; at = text.indexOf(phrase, at + 1)) {
            int end = at + phrase.length();
            boolean cleanStart = at == 0 || !joins(text.charAt(at - 1), text.charAt(at));
            boolean cleanEnd = end == text.length() || !joins(text.charAt(end - 1), text.charAt(end));
            if (cleanStart && cleanEnd) {
                return true;
            }
        }
        return false;
    }

    private static boolean joins(char left, char right) {
        return Character.isLetterOrDigit(left) && Character.isLetterOrDigit(right);
    }

    static Set<BigDecimal> numbersIn(String text) {
        Set<BigDecimal> numbers = new LinkedHashSet<>();
        Matcher digits = DIGITS.matcher(text);
        while (digits.find()) {
            String token = digits.group();
            // 1,200 is a thousands separator; 1,5 and 1.5 are decimals.
            token = token.matches("\\d{1,3}(,\\d{3})+") ? token.replace(",", "") : token.replace(',', '.');
            try {
                numbers.add(normalize(new BigDecimal(token)));
            } catch (NumberFormatException e) {
                for (String part : token.split("\\.")) {
                    numbers.add(normalize(new BigDecimal(part)));
                }
            }
        }
        Matcher words = WORD.matcher(text);
        while (words.find()) {
            Integer value = NUMBER_WORDS.get(words.group().toLowerCase(Locale.ROOT));
            if (value != null) {
                numbers.add(normalize(BigDecimal.valueOf(value)));
            }
        }
        return numbers;
    }

    private static BigDecimal normalize(BigDecimal value) {
        return value.signum() == 0 ? BigDecimal.ZERO : new BigDecimal(value.stripTrailingZeros().toPlainString());
    }
}
