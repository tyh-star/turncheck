package app.turncheck.eval;

import app.turncheck.ai.AiProperties;
import app.turncheck.ai.SuggestionService;
import app.turncheck.ai.photo.PhotoCheckService;
import org.springframework.boot.Banner;
import org.springframework.boot.WebApplicationType;
import org.springframework.boot.builder.SpringApplicationBuilder;
import org.springframework.boot.context.properties.EnableConfigurationProperties;
import org.springframework.context.ApplicationContext;
import org.springframework.context.annotation.ComponentScan;

import java.io.IOException;
import java.io.InputStream;
import java.nio.file.Path;
import java.util.List;
import java.util.Properties;

/**
 * The command lines for the two evaluations: {@code evaluate cases.csv [output folder] [--options]} for the labels and
 * {@code check-photos photo-folder [output folder] [--options]} for the photo check.
 * They start only the AI package, so they never touch the inspection and can run beside the app.
 */
@ComponentScan("app.turncheck.ai")
@EnableConfigurationProperties(AiProperties.class)
public class Evaluation {

    private static final int WORKERS = 4;

    private interface Work {
        void run(ApplicationContext context, Path input, Path output) throws IOException;
    }

    /** @return the exit code: 0 only when every case has a record */
    public static int labels(List<String> arguments) {
        return start(arguments, "evaluate cases.csv [output folder]", (context, cases, folder) ->
                new EvaluationRun(context.getBean(SuggestionService.class), context.getBean(AiProperties.class).effort(),
                        commit(), WORKERS, System.out).run(cases, folder));
    }

    /** @return the exit code: 0 only when the service answered for every photo */
    public static int photos(List<String> arguments) {
        return start(arguments, "check-photos photo-folder [output folder]", (context, photos, folder) ->
                new PhotoRun(context.getBean(PhotoCheckService.class), context.getBean(AiProperties.class).effort(),
                        commit(), WORKERS, System.out).run(photos, folder));
    }

    private static int start(List<String> arguments, String use, Work work) {
        List<String> files = arguments.stream().filter(a -> !a.startsWith("--")).toList();
        String[] options = arguments.stream().filter(a -> a.startsWith("--")).toArray(String[]::new);
        if (files.isEmpty() || files.size() > 2) {
            System.err.println("Use: " + use);
            return 2;
        }
        try (var context = new SpringApplicationBuilder(Evaluation.class).web(WebApplicationType.NONE)
                .bannerMode(Banner.Mode.OFF).logStartupInfo(false).run(options)) {
            work.run(context, Path.of(files.get(0)), Path.of(files.size() == 2 ? files.get(1) : "evals"));
            return 0;
        } catch (EvaluationException e) {
            System.err.println(e.getMessage());
            return 1;
        } catch (IOException e) {
            System.err.println("A file could not be read or written: " + e.getMessage());
            return 1;
        }
    }

    /** The commit this program was built from. */
    static String commit() throws IOException {
        Properties git = new Properties();
        try (InputStream in = Evaluation.class.getResourceAsStream("/git.properties")) {
            if (in != null) {
                git.load(in);
            }
        }
        String commit = git.getProperty("git.commit.id.full", "unknown");
        return Boolean.parseBoolean(git.getProperty("git.dirty")) ? commit + " with uncommitted changes" : commit;
    }
}
