package app.turncheck.web;

import org.springframework.boot.context.event.ApplicationReadyEvent;
import org.springframework.context.event.EventListener;
import org.springframework.stereotype.Component;

/** Prints the address once the app can be opened, with the port that is really used. */
@Component
class ReadyMessage {

    @EventListener
    void ready(ApplicationReadyEvent event) {
        // There is no port when a command such as "evaluate" runs without the web pages.
        String port = event.getApplicationContext().getEnvironment().getProperty("local.server.port");
        if (port != null) {
            System.out.println("TurnCheck is ready: http://localhost:" + port);
        }
    }
}
