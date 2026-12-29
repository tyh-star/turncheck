package app.turncheck;

import app.turncheck.eval.Evaluation;
import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.SpringBootApplication;
import org.springframework.boot.context.properties.ConfigurationPropertiesScan;

import java.util.List;

@SpringBootApplication
@ConfigurationPropertiesScan
public class TurnCheckApplication {

    public static void main(String[] args) {
        if (args.length > 0 && args[0].equalsIgnoreCase("evaluate")) {
            System.exit(Evaluation.labels(List.of(args).subList(1, args.length)));
        }
        if (args.length > 0 && args[0].equalsIgnoreCase("check-photos")) {
            System.exit(Evaluation.photos(List.of(args).subList(1, args.length)));
        }
        SpringApplication.run(TurnCheckApplication.class, args);
    }
}
