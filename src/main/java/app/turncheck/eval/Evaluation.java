package app.turncheck.eval;

import app.turncheck.ai.AiProperties;
import app.turncheck.ai.SuggestionService;
import org.springframework.boot.Banner;
import org.springframework.boot.WebApplicationType;
import org.springframework.boot.builder.SpringApplicationBuilder;
import org.springframework.boot.context.properties.EnableConfigurationProperties;
import org.springframework.context.annotation.ComponentScan;

import java.io.IOException;
import java.io.InputStream;
import java.nio.file.Path;
import java.util.List;
import java.util.Properties;

/**
 * The command line for an evaluation: {@code evaluate cases.csv [output folder] [--options]}.
 * It starts only the AI package, so it never touches the inspection and can run beside the app.
 */
@ComponentScan("app.turncheck.ai")
@EnableConfigurationProperties(AiProperties.class)
public class Evaluation {

    private static final int WORKERS = 4;

    /** @return the exit code: 0 only when every case has a record */
    public static int main(List<String> arguments) {
        List<String> files = arguments.stream().filter(a -> !a.startsWith("--")).toList();
        String[] options = arguments.stream().filter(a -> a.startsWith("--")).toArray(String[]::new);
        if (files.isEmpty() || files.size() > 2) {
            System.err.println("Use: evaluate cases.csv [output folder]");
            return 2;
        }
        try (var context = new SpringApplicationBuilder(Evaluation.class).web(WebApplicationType.NONE)
                .bannerMode(Banner.Mode.OFF).logStartupInfo(false).run(options)) {
            new EvaluationRun(context.getBean(SuggestionService.class), context.getBean(AiProperties.class).effort(),
                    commit(), WORKERS, System.out)
                    .run(Path.of(files.get(0)), Path.of(files.size() == 2 ? files.get(1) : "evals"));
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
