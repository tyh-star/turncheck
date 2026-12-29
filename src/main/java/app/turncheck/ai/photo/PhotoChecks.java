package app.turncheck.ai.photo;

import app.turncheck.ai.SuggestionChecks;
import app.turncheck.ai.SuggestionChecks.Failure;

import java.util.ArrayList;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Set;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/** The checks every photo reading must pass before a person sees it. */
final class PhotoChecks {

    static final int MOST_FINDINGS = 3;
    static final int MOST_WORDS = 15;
    static final double LARGEST_BOX = 0.5;

    /** The three labels in any form. A photo check must not hint at one. */
    private static final Pattern LABEL = words("normal[ _-]wear|wear|wears|wearing|damag\\w*|maintenance");

    /**
     * Cost, who pays, and any person who could have caused it. "Deposit" alone is allowed,
     * because it is also a word for limescale.
     */
    private static final Pattern RESPONSIBILITY = words(
            "pay|pays|paid|paying|payer|payable|payments?|costs?|costly|prices?|priced|expenses?|expensive|cheap\\w*"
                    + "|charge|charges|charged|charging|chargeable|bill|bills|billed|billing|invoices?|invoiced|fees?"
                    + "|(?:security|rental|tenancy) deposits?|deduct\\w*|refund\\w*|reimburs\\w*|compensat\\w*"
                    + "|owe|owes|owed|owing|dollars?|liab\\w*|legal\\w*|illegal\\w*|lawful\\w*|unlawful\\w*|lawsuits?"
                    + "|negligen\\w*|neglect\\w*|careless\\w*|responsib\\w*|fault|blame\\w*|abus\\w*|misus\\w*|vandal\\w*"
                    + "|deliberate\\w*|intentional\\w*|tenants?|landlords?|owners?|occupants?|occupiers?|renters?|residents?"
                    + "|lessees?|lessors?|someone|somebody|who caused|child|children|kids?|pets?|dogs?|cats?|smokers?");

    private static final Pattern NEW = words(
            "new|newer|newly|recent|recently|fresh|freshly|since move[ -]?in|after move[ -]?in|not there before"
                    + "|(?:not|wasn['\u2019]t|weren['\u2019]t|absent|missing) (?:visible |present |there |seen )?(?:at|in|on|from) (?:the )?move[ -]?in\\b.*"
                    + "|appeared|has changed|have changed|worsened|worse than");

    private PhotoChecks() {
    }

    static List<Failure> check(PhotoFacts facts, PhotoAnswer answer) {
        List<Failure> failures = new ArrayList<>();
        View view = View.fromWire(answer.view()).orElse(null);
        checkView(facts, answer.view(), view, failures);
        if (answer.findings().size() > MOST_FINDINGS) {
            failures.add(new Failure("output", "There are " + answer.findings().size() + " findings. The most is " + MOST_FINDINGS + "."));
        }
        for (int i = 0; i < answer.findings().size(); i++) {
            checkFinding(facts, view, answer.findings().get(i), "Finding " + (i + 1) + ": ", failures);
        }
        return List.copyOf(failures);
    }

    private static void checkView(PhotoFacts facts, String wire, View view, List<Failure> failures) {
        boolean hasMoveIn = !facts.moveInPhotos().isEmpty();
        if (view == null) {
            failures.add(new Failure("view", "The view \"" + wire + "\" is not one of: same_spot, different_spot, no_move_in_photo."));
        } else if (hasMoveIn && view == View.NO_MOVE_IN_PHOTO) {
            failures.add(new Failure("view", "The view is no_move_in_photo, but there is a move-in photo."));
        } else if (!hasMoveIn && view != View.NO_MOVE_IN_PHOTO) {
            failures.add(new Failure("view", "The view is " + wire + ", but there is no move-in photo."));
        }
    }

    private static void checkFinding(PhotoFacts facts, View view, Finding finding, String where, List<Failure> failures) {
        if (finding.photo() < 0 || finding.photo() >= facts.moveOutPhotos().size()) {
            failures.add(new Failure("output", where + "it is not on one of the move-out photos."));
        } else if (finding.box() == null || !finding.box().insidePhoto()) {
            failures.add(new Failure("box", where + "the box is not completely inside the photo."));
        } else if (finding.box().area() > LARGEST_BOX) {
            failures.add(new Failure("box", where + "the box covers more than half of the photo."));
        }
        if (finding.noteQuote() != null && !SuggestionChecks.containsPhrase(facts.moveOutNote(), finding.noteQuote())) {
            failures.add(new Failure("quote", where + "the quoted words \"" + finding.noteQuote() + "\" are not in the move-out note."));
        }
        checkText(view, "seen", finding.seen(), where, failures);
        checkText(view, "check", finding.check(), where, failures);
    }

    private static void checkText(View view, String field, String text, String where, List<Failure> failures) {
        if (text == null || text.isBlank()) {
            failures.add(new Failure("output", where + "\"" + field + "\" is empty."));
            return;
        }
        int words = text.strip().split("\\s+").length;
        if (words > MOST_WORDS) {
            failures.add(new Failure("output", where + "\"" + field + "\" has " + words + " words. The most is " + MOST_WORDS + "."));
        }
        for (String term : found(LABEL, text)) {
            failures.add(new Failure("label", where + "\"" + field + "\" says \"" + term + "\". It must not name or hint at a label."));
        }
        for (String term : found(RESPONSIBILITY, text)) {
            failures.add(new Failure("responsibility", where + "\"" + field + "\" says \"" + term
                    + "\". It must not discuss cost, who pays or who caused it."));
        }
        if (view != View.SAME_SPOT) {
            for (String term : found(NEW, text)) {
                failures.add(new Failure("new", where + "\"" + field + "\" says \"" + term
                        + "\", but the photos don't show the same spot on both dates."));
            }
        }
    }

    /** For two readings that disagree about the view: then neither may claim that something is new. */
    static boolean callsSomethingNew(Finding finding) {
        return !found(NEW, finding.seen()).isEmpty() || !found(NEW, finding.check()).isEmpty();
    }

    private static Pattern words(String any) {
        return Pattern.compile("(?<![\\p{L}\\p{N}])(?:" + any + ")(?![\\p{L}\\p{N}])",
                Pattern.CASE_INSENSITIVE | Pattern.UNICODE_CASE);
    }

    private static Set<String> found(Pattern pattern, String text) {
        Set<String> terms = new LinkedHashSet<>();
        Matcher matcher = pattern.matcher(text);
        while (matcher.find()) {
            terms.add(matcher.group().toLowerCase(Locale.ROOT));
        }
        return terms;
    }
}
