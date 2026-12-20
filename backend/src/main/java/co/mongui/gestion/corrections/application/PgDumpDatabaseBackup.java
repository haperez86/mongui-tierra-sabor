package co.mongui.gestion.corrections.application;

import java.io.IOException;
import java.net.URI;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.StandardCopyOption;
import java.nio.file.attribute.PosixFilePermissions;
import java.time.Clock;
import java.time.ZoneOffset;
import java.time.format.DateTimeFormatter;
import java.util.ArrayList;
import java.util.List;
import java.util.concurrent.TimeUnit;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import java.util.stream.Stream;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Component;

import co.mongui.gestion.shared.error.BusinessException;

/**
 * Respaldo con {@code pg_dump -Fc}. Reglas: la versión de {@code pg_dump} debe ser la del servidor; la clave nunca va en
 * los argumentos (el proceso hijo la recibe en {@code PGPASSWORD}, o usa {@code .pgpass} si no hay clave configurada);
 * el respaldo va a una carpeta propia fuera de cualquier ruta pública con permisos 700/600; antes de empezar se verifica
 * el espacio libre; al terminar se comprueba que {@code pg_restore --list} lo lee, y se conservan solo los últimos
 * {@code app.backup.keep} (10) respaldos de reinicio. Nada de esto se toca si algo falla: el reinicio no empieza.
 */
@Component
public class PgDumpDatabaseBackup implements DatabaseBackup {

    private static final Logger log = LoggerFactory.getLogger(PgDumpDatabaseBackup.class);
    static final String PREFIX = "mongui_reset_";
    static final String SUFFIX = ".dump";
    private static final Pattern VERSION = Pattern.compile("(\\d+)(?:\\.\\d+)*");
    private static final DateTimeFormatter STAMP = DateTimeFormatter.ofPattern("yyyyMMdd_HHmmss").withZone(ZoneOffset.UTC);

    private final JdbcTemplate jdbc;
    private final Clock clock;
    private final String url;
    private final String user;
    private final String password;
    private final Path dir;
    private final String pgDump;
    private final String pgRestore;
    private final int keep;

    public PgDumpDatabaseBackup(JdbcTemplate jdbc, Clock clock, @Value("${spring.datasource.url}") String url,
            @Value("${spring.datasource.username}") String user, @Value("${spring.datasource.password:}") String password,
            @Value("${app.backup.dir:${user.home}/mongui-backups}") String dir,
            @Value("${app.backup.pg-dump:pg_dump}") String pgDump,
            @Value("${app.backup.pg-restore:pg_restore}") String pgRestore, @Value("${app.backup.keep:10}") int keep) {
        this.jdbc = jdbc;
        this.clock = clock;
        this.url = url;
        this.user = user;
        this.password = password;
        this.dir = Path.of(dir).toAbsolutePath();
        this.pgDump = pgDump;
        this.pgRestore = pgRestore;
        this.keep = Math.max(1, keep);
    }

    @Override
    public Path backup() {
        try {
            requireSameMajorVersion();
            prepareDirectory();
            requireDiskSpace();
            Path target = dir.resolve(PREFIX + STAMP.format(clock.instant()) + SUFFIX);
            Path partial = dir.resolve(target.getFileName() + ".partial");
            try {
                dump(partial);
                verify(partial);
                Files.move(partial, target, StandardCopyOption.ATOMIC_MOVE);
                restrict(target, "rw-------");
            } finally {
                Files.deleteIfExists(partial);
            }
            rotate();
            return target;
        } catch (IOException e) {
            throw failed("No se pudo escribir el respaldo: " + e.getMessage());
        }
    }

    private void requireSameMajorVersion() throws IOException {
        Integer serverNum = jdbc.queryForObject("select current_setting('server_version_num')::int", Integer.class);
        int server = serverNum == null ? -1 : serverNum / 10000;
        String out = run(List.of(pgDump, "--version"), false).trim();
        Matcher m = VERSION.matcher(out.substring(out.indexOf(')') + 1));
        int client = m.find() ? Integer.parseInt(m.group(1)) : -2;
        if (client != server) {
            throw failed("pg_dump es versión " + client + " y el servidor es " + server + ": deben coincidir.");
        }
    }

    private void prepareDirectory() throws IOException {
        if (!Files.isDirectory(dir)) {
            Files.createDirectories(dir);
        }
        restrict(dir, "rwx------");
    }

    /** Pide al menos el tamaño actual de la base (el dump comprimido casi siempre es menor) más un 10 % de margen. */
    private void requireDiskSpace() throws IOException {
        Long size = jdbc.queryForObject("select pg_database_size(current_database())", Long.class);
        long needed = (size == null ? 0 : size) + (size == null ? 0 : size) / 10 + 64L * 1024 * 1024;
        long free = Files.getFileStore(dir).getUsableSpace();
        if (free < needed) {
            throw new BusinessException(HttpStatus.INSUFFICIENT_STORAGE, "Sin espacio para el respaldo: hay "
                    + free / (1024 * 1024) + " MB libres y se necesitan " + needed / (1024 * 1024) + " MB.");
        }
    }

    private void dump(Path file) throws IOException {
        URI uri = URI.create(url.startsWith("jdbc:") ? url.substring(5) : url);
        String database = uri.getPath().startsWith("/") ? uri.getPath().substring(1) : uri.getPath();
        List<String> command = new ArrayList<>(List.of(pgDump, "-Fc", "--no-password", "-h", uri.getHost(),
                "-p", String.valueOf(uri.getPort() > 0 ? uri.getPort() : 5432), "-U", user, "-d", database, "-f",
                file.toString()));
        run(command, true);
        if (!Files.exists(file) || Files.size(file) == 0) {
            throw failed("pg_dump no generó el archivo.");
        }
        restrict(file, "rw-------");
    }

    private void verify(Path file) throws IOException {
        run(List.of(pgRestore, "--list", file.toString()), false);
    }

    /** Ejecuta un proceso con un tiempo máximo; la clave solo viaja en el entorno del hijo, nunca en la línea de comandos. */
    private String run(List<String> command, boolean withPassword) throws IOException {
        ProcessBuilder builder = new ProcessBuilder(command).redirectErrorStream(true);
        if (withPassword && password != null && !password.isEmpty()) {
            builder.environment().put("PGPASSWORD", password);
        }
        Process process = builder.start();
        try {
            String output = new String(process.getInputStream().readAllBytes(), StandardCharsets.UTF_8);
            if (!process.waitFor(15, TimeUnit.MINUTES)) {
                process.destroyForcibly();
                throw failed("El respaldo tardó demasiado y se canceló.");
            }
            if (process.exitValue() != 0) {
                throw failed(command.get(0) + " terminó con error: " + output.strip());
            }
            return output;
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
            process.destroyForcibly();
            throw failed("El respaldo se interrumpió.");
        }
    }

    private void rotate() throws IOException {
        try (Stream<Path> files = Files.list(dir)) {
            List<Path> old = files.filter(p -> p.getFileName().toString().startsWith(PREFIX)
                    && p.getFileName().toString().endsWith(SUFFIX)).sorted().toList();
            for (int i = 0; i < old.size() - keep; i++) {
                Files.deleteIfExists(old.get(i));
            }
        }
    }

    /** Permisos POSIX donde el sistema de archivos los admite; en otros (Windows de desarrollo) se omite. */
    private static void restrict(Path path, String perms) {
        try {
            Files.setPosixFilePermissions(path, PosixFilePermissions.fromString(perms));
        } catch (UnsupportedOperationException | IOException e) {
            log.warn("No se pudieron fijar permisos {} en {}", perms, path);
        }
    }

    private static BusinessException failed(String message) {
        return BusinessException.coded(HttpStatus.INTERNAL_SERVER_ERROR, "BACKUP_FAILED", message);
    }
}
