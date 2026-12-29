package app.turncheck.inspection;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.springframework.boot.env.YamlPropertySourceLoader;
import org.springframework.core.io.ClassPathResource;

import java.nio.file.Path;
import java.sql.Connection;
import java.sql.DriverManager;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.sql.Statement;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * Every save must still be there after the app is stopped by force.
 * H2 2.5.252 lost the saves it made after it began to reuse space in its file, 45 seconds after the start.
 */
class ForcedStopTest {

    private static final int SAVES = 60;

    @Test
    void keepsEverySaveOnceTheDatabaseReusesSpaceInItsFile(@TempDir Path folder) throws Exception {
        String url = appUrl().replace("${turncheck.data-dir}", folder.toString().replace('\\', '/'));

        Process app = new ProcessBuilder(Path.of(System.getProperty("java.home"), "bin", "java").toString(),
                "-cp", System.getProperty("java.class.path"), SavesAndStops.class.getName(), url)
                .redirectErrorStream(true).start();
        String output = new String(app.getInputStream().readAllBytes());

        assertThat(app.waitFor()).as(output).isEqualTo(SavesAndStops.STOPPED);
        try (Connection db = DriverManager.getConnection(url, "sa", "");
             ResultSet saved = db.createStatement().executeQuery("select note from entry")) {
            saved.next();
            assertThat(saved.getString(1)).isEqualTo("save " + SAVES);
        }
    }

    /** The address the app itself uses, with its options. */
    private static String appUrl() throws Exception {
        return (String) new YamlPropertySourceLoader().load("app", new ClassPathResource("application.yml")).getFirst()
                .getProperty("spring.datasource.url");
    }

    /** Runs as a program of its own, so that it can stop without closing the database. */
    static class SavesAndStops {

        static final int STOPPED = 7;

        public static void main(String[] args) throws SQLException, InterruptedException {
            Connection db = DriverManager.getConnection(args[0], "sa", "");
            Statement sql = db.createStatement();
            // Half a second instead of 45 seconds until space is reused, so the test is quick.
            sql.execute("set retention_time 500");
            sql.execute("create table entry (note varchar(100))");
            sql.execute("insert into entry values ('')");
            for (int i = 1; i <= SAVES; i++) {
                sql.execute("update entry set note = 'save " + i + "'");
                Thread.sleep(25);
            }
            Runtime.getRuntime().halt(STOPPED);
        }
    }
}
