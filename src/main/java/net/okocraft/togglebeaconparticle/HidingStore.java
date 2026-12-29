package net.okocraft.togglebeaconparticle;

import org.jspecify.annotations.NullMarked;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.StandardOpenOption;
import java.util.Collections;
import java.util.HashSet;
import java.util.Set;
import java.util.UUID;
import java.util.logging.Logger;
import java.util.stream.Collectors;

@NullMarked
final class HidingStore {

    private final Set<UUID> hiding = Collections.synchronizedSet(new HashSet<>());
    private final Path file;
    private final Logger logger;
    private boolean loadFailed;

    HidingStore(Path file, Logger logger) {
        this.file = file;
        this.logger = logger;
    }

    boolean contains(UUID uuid) {
        return this.hiding.contains(uuid);
    }

    /**
     * Toggles whether the player hides the particles.
     *
     * @return {@code true} if the player hides them now
     */
    boolean toggle(UUID uuid) {
        synchronized (this.hiding) {
            if (this.hiding.remove(uuid)) {
                return false;
            }
            this.hiding.add(uuid);
            return true;
        }
    }

    void load() {
        if (!Files.isRegularFile(this.file)) {
            return;
        }

        try {
            // Decode leniently: a malformed byte becomes U+FFFD, so only its own line is rejected below.
            String content = new String(Files.readAllBytes(this.file), StandardCharsets.UTF_8);
            content.lines().forEach(line -> {
                String entry = line.strip();
                if (entry.isEmpty()) {
                    return;
                }

                try {
                    this.hiding.add(UUID.fromString(entry));
                } catch (IllegalArgumentException e) {
                    this.logger.warning("Invalid uuid: " + line);
                }
            });
        } catch (IOException e) {
            this.loadFailed = true;
            this.logger.severe("Could not load players who hiding beacon particles. Message: " + e.getMessage());
        }
    }

    void save() {
        if (this.loadFailed) {
            // The file could not be read, so what is in memory is incomplete: keep the file as it is.
            this.logger.warning("players.txt was not loaded, so it is left untouched and the changes of this session are not saved.");
            return;
        }

        String content;
        // The iteration of a synchronized set must be synchronized manually.
        synchronized (this.hiding) {
            content = this.hiding.stream().map(UUID::toString).collect(Collectors.joining(System.lineSeparator()));
        }

        try {
            Path parent = this.file.getParent();

            if (!Files.isDirectory(parent)) {
                Files.createDirectories(parent);
            }

            Files.writeString(this.file, content, StandardCharsets.UTF_8, StandardOpenOption.CREATE, StandardOpenOption.TRUNCATE_EXISTING);
        } catch (IOException e) {
            this.logger.severe("Could not save players who hiding beacon particles. Message: " + e.getMessage());
        }
    }
}
