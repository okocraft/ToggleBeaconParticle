package net.okocraft.togglebeaconparticle;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.FileSystems;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.attribute.PosixFilePermissions;
import java.util.ArrayList;
import java.util.List;
import java.util.Set;
import java.util.UUID;
import java.util.logging.Handler;
import java.util.logging.Level;
import java.util.logging.LogRecord;
import java.util.logging.Logger;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.junit.jupiter.api.Assumptions.assumeFalse;
import static org.junit.jupiter.api.Assumptions.assumeTrue;

class HidingStoreTest {

    private static final UUID ALICE = UUID.fromString("00000000-0000-0000-0000-00000000000a");
    private static final UUID BOB = UUID.fromString("00000000-0000-0000-0000-00000000000b");
    private static final UUID ERIN = UUID.fromString("00000000-0000-0000-0000-00000000000e");

    @TempDir
    Path directory;

    private final List<LogRecord> logs = new ArrayList<>();
    private Logger logger;
    private Path file;

    @BeforeEach
    void setUp() {
        this.logger = Logger.getAnonymousLogger();
        this.logger.setUseParentHandlers(false);
        this.logger.addHandler(new Handler() {
            @Override
            public void publish(LogRecord record) {
                logs.add(record);
            }

            @Override
            public void flush() {
            }

            @Override
            public void close() {
            }
        });
        this.file = this.directory.resolve("plugin").resolve("players.txt");
    }

    private HidingStore store() {
        return new HidingStore(this.file, this.logger);
    }

    private HidingStore loaded() {
        var store = this.store();
        store.load();
        return store;
    }

    private void write(String content) throws IOException {
        Files.createDirectories(this.file.getParent());
        Files.writeString(this.file, content, StandardCharsets.UTF_8);
    }

    private List<String> messages(Level level) {
        return this.logs.stream().filter(record -> record.getLevel() == level).map(LogRecord::getMessage).toList();
    }

    @Test
    void toggleHidesThenShowsAgain() {
        var store = this.store();

        assertFalse(store.contains(ALICE));
        assertTrue(store.toggle(ALICE));
        assertTrue(store.contains(ALICE));
        assertFalse(store.toggle(ALICE));
        assertFalse(store.contains(ALICE));
    }

    @Test
    void toggleOnlyAffectsThePlayerItIsCalledFor() {
        var store = this.store();

        store.toggle(ALICE);

        assertFalse(store.contains(BOB));
    }

    @Test
    void aMissingFileIsAnEmptyList() {
        var store = this.loaded();

        assertFalse(store.contains(ALICE));
        assertEquals(List.of(), this.logs);
    }

    @Test
    void theListedPlayersAreLoaded() throws IOException {
        this.write(ALICE + "\n" + ERIN + "\n");

        var store = this.loaded();

        assertTrue(store.contains(ALICE));
        assertTrue(store.contains(ERIN));
        assertFalse(store.contains(BOB));
    }

    @Test
    void aLineThatIsNotAUuidIsOnlyAWarningAndTheOthersAreLoaded() throws IOException {
        this.write("not-a-uuid\n" + ALICE + "\n" + ERIN + "\n");

        var store = this.loaded();

        assertEquals(List.of("Invalid uuid: not-a-uuid"), this.messages(Level.WARNING));
        assertTrue(store.contains(ALICE));
        assertTrue(store.contains(ERIN));
    }

    @Test
    void whitespaceAroundAUuidIsTrimmedAndNotReported() throws IOException {
        this.write("  " + ALICE + "\r\n" + ERIN + "\t \r\n\r\n   \r\n");

        var store = this.loaded();

        assertTrue(store.contains(ALICE));
        assertTrue(store.contains(ERIN));
        assertEquals(List.of(), this.logs);
    }

    @Test
    void aLineThatIsNotValidUtf8IsSkippedAndTheOthersAreKept() throws IOException {
        Files.createDirectories(this.file.getParent());
        var bytes = new ByteArrayOutputStream();
        bytes.writeBytes((ALICE + "\n").getBytes(StandardCharsets.UTF_8));
        bytes.writeBytes(new byte[]{(byte) 0xC3, (byte) 0x28, '\n'});
        bytes.writeBytes((ERIN + "\n").getBytes(StandardCharsets.UTF_8));
        Files.write(this.file, bytes.toByteArray());

        var store = this.loaded();

        assertEquals(1, this.messages(Level.WARNING).size());
        assertTrue(store.contains(ALICE));
        assertTrue(store.contains(ERIN));
    }

    @Test
    void saveWritesOneUuidPerLineAndCreatesTheFolder() throws IOException {
        var store = this.store();
        store.toggle(ALICE);
        store.toggle(BOB);

        store.save();

        assertEquals(
                Set.of(ALICE.toString(), BOB.toString()),
                Set.copyOf(Files.readAllLines(this.file))
        );
    }

    @Test
    void whatWasSavedIsLoadedAgain() {
        var store = this.store();
        store.toggle(ALICE);
        store.toggle(BOB);
        store.toggle(BOB);
        store.save();

        var restarted = this.loaded();

        assertTrue(restarted.contains(ALICE));
        assertFalse(restarted.contains(BOB));
    }

    @Test
    void saveReplacesTheOldContent() throws IOException {
        this.write(ALICE + "\n" + ERIN + "\n");
        var store = this.loaded();
        store.toggle(ERIN);

        store.save();

        assertEquals(List.of(ALICE.toString()), Files.readAllLines(this.file));
    }

    @Test
    void validEntriesStayInTheFileAfterABadLine() throws IOException {
        this.write(ALICE + "\nnot-a-uuid\n" + ERIN + "\n");
        var store = this.loaded();

        store.save();

        assertEquals(
                Set.of(ALICE.toString(), ERIN.toString()),
                Set.copyOf(Files.readAllLines(this.file))
        );
    }

    @Test
    void aFileThatCannotBeReadIsLeftUntouched() throws IOException {
        assumeTrue(FileSystems.getDefault().supportedFileAttributeViews().contains("posix"));
        this.write(ALICE + "\n");
        Files.setPosixFilePermissions(this.file, Set.of());
        // Not readable is not true for the superuser or a file system without permissions.
        assumeFalse(Files.isReadable(this.file));
        var store = this.store();

        store.load();
        store.toggle(BOB);
        store.save();

        Files.setPosixFilePermissions(this.file, PosixFilePermissions.fromString("rw-------"));
        assertEquals(List.of(ALICE.toString()), Files.readAllLines(this.file));
        assertEquals(1, this.messages(Level.SEVERE).size());
    }
}
