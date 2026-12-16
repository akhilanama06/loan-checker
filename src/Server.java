import com.sun.net.httpserver.HttpServer;

import java.awt.Desktop;
import java.io.IOException;
import java.io.OutputStream;
import java.net.BindException;
import java.net.InetAddress;
import java.net.InetSocketAddress;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Duration;

/** Small local web server for the project. Run this class from IntelliJ. */
public class Server {

    public static void main(String[] args) throws IOException {
        Path root = findWebFolder();
        HttpServer server = null;
        int port = 8080;
        while (server == null) {
            try {
                server = HttpServer.create(new InetSocketAddress(InetAddress.getLoopbackAddress(), port), 0);
            } catch (BindException e) {
                if (++port > 8100) throw e;
            }
        }

        String apiKey = readApiKey(root.getParent());
        System.out.println(apiKey.isEmpty() ? "Claude AI: no API key, using built-in tips (see README)." : "Claude AI: API key loaded.");

        server.createContext("/api/ai", exchange -> {
            String host = exchange.getRequestHeaders().getFirst("Host");
            String type = exchange.getRequestHeaders().getFirst("Content-Type");
            boolean local = host != null && (host.startsWith("localhost:") || host.startsWith("127.0.0.1:"));
            if (!local || !"POST".equals(exchange.getRequestMethod()) || type == null || !type.startsWith("application/json")) {
                exchange.sendResponseHeaders(403, -1);
                exchange.close();
                return;
            }
            if (apiKey.isEmpty()) {
                exchange.sendResponseHeaders(503, -1);
                exchange.close();
                return;
            }
            try {
                HttpRequest request = HttpRequest.newBuilder(URI.create("https://api.anthropic.com/v1/messages"))
                        .timeout(Duration.ofSeconds(60))
                        .header("x-api-key", apiKey)
                        .header("anthropic-version", "2023-06-01")
                        .header("content-type", "application/json")
                        .POST(HttpRequest.BodyPublishers.ofByteArray(exchange.getRequestBody().readNBytes(20_000)))
                        .build();
                HttpResponse<byte[]> reply = HttpClient.newHttpClient().send(request, HttpResponse.BodyHandlers.ofByteArray());
                if (reply.statusCode() != 200) System.out.println("Claude API error " + reply.statusCode() + ": " + new String(reply.body()));
                exchange.getResponseHeaders().set("Content-Type", "application/json");
                exchange.sendResponseHeaders(reply.statusCode(), reply.body().length);
                exchange.getResponseBody().write(reply.body());
            } catch (Exception e) {
                System.out.println("Could not reach Claude API: " + e);
                exchange.sendResponseHeaders(502, -1);
            }
            exchange.close();
        });

        server.createContext("/", exchange -> {
            String path = exchange.getRequestURI().getPath();
            if (path.equals("/")) path = "/index.html";
            Path file = root.resolve(path.substring(1)).normalize();

            if (!file.startsWith(root) || !Files.isRegularFile(file)) {
                exchange.sendResponseHeaders(404, -1);
                exchange.close();
                return;
            }
            byte[] body = Files.readAllBytes(file);
            exchange.getResponseHeaders().set("Content-Type", contentType(file.toString()));
            exchange.sendResponseHeaders(200, body.length);
            try (OutputStream out = exchange.getResponseBody()) {
                out.write(body);
            }
        });
        server.start();

        String url = "http://localhost:" + port;
        System.out.println("AI Loan Eligibility Checker is running at " + url);
        System.out.println("Press the Stop button in IntelliJ to stop it.");
        try {
            if (Desktop.isDesktopSupported()) Desktop.getDesktop().browse(URI.create(url));
        } catch (Exception e) {
            System.out.println("Open this address in your browser: " + url);
        }
    }

    /** Environment variable first, then the api-key.txt file in the project folder. */
    private static String readApiKey(Path project) throws IOException {
        String key = System.getenv("ANTHROPIC_API_KEY");
        if (key != null && !key.isBlank()) return key.trim();
        Path file = project.resolve("api-key.txt");
        return Files.exists(file) ? Files.readString(file).trim() : "";
    }

    private static Path findWebFolder() {
        for (String candidate : new String[]{"web", "../web", "loan-checker/web"}) {
            Path p = Path.of(candidate).toAbsolutePath().normalize();
            if (Files.isDirectory(p)) return p;
        }
        throw new IllegalStateException("'web' folder not found. Open the loan-checker folder itself in IntelliJ.");
    }

    private static String contentType(String name) {
        if (name.endsWith(".html")) return "text/html; charset=utf-8";
        if (name.endsWith(".css")) return "text/css; charset=utf-8";
        if (name.endsWith(".js")) return "application/javascript; charset=utf-8";
        return "application/octet-stream";
    }
}
