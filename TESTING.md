# Game Test Guidelines

## Scope

These tests provide the in-game smoke coverage needed before releasing ToggleBeaconParticle. A PASS means that the plugin's user-visible behavior works on the current Paper runtime:

- `/togglebeaconparticle` (`/tbp`) turns the particles of the player's own beacon effects off and on again, and other players are not affected.
- The console is refused, and the `togglebeaconparticle.command` permission decides who can toggle.
- Every effect of a beacon pulse (primary and secondary) is affected.
- The choice survives a rejoin and a graceful restart through `plugins/ToggleBeaconParticle/players.txt`, and a hand-edited file is loaded (surrounding whitespace is trimmed, a malformed line is skipped).
- No plugin-related runtime exceptions occur during the test flow.

The Baseline Smoke Tests below are automated in [`e2e/`](e2e), one scenario file per plan item (`OP-000`, `BT-001` to `BT-007`). They run on a real Paper server with bot players: build the plugin with `./gradlew build`, then run `paper-e2e run` in `e2e/` (the version of `paper-e2e` is pinned in `e2e/e2e.config.json`; see its [README](https://github.com/okocraft/public-ops/tree/main/paper-e2e)), or start the `E2E` workflow before a release.

A bot has no renderer. The tests observe the particle flag of the `entity_effect` packet a beacon pulse sends to the player, and the particle list of the player in the `entity_metadata` that other players receive. Whether a real client draws no particles stays a manual check.

## Core Behaviors

### CB-001: Toggle command

Description:
`/togglebeaconparticle` (alias `/tbp`) flips a per-player flag. The first run turns the particles off ("Beacon effect particle turned off"), the next run turns them on ("... turned on"). The flag is stored per player UUID, so players do not affect each other. Extra arguments are ignored.

Importance:
This is the only user interface of the plugin.

Related code:
- `src/main/java/net/okocraft/togglebeaconparticle/ToggleBeaconParticle.java`
- `src/main/resources/plugin.yml`

### CB-002: Command rejection and permission

Description:
A non-player sender (the console, also through `execute as`) is answered "This command can only be executed by the player." and nothing is toggled. A player without `togglebeaconparticle.command` is answered "You don't have the permission to execute this command." and nothing is toggled. The permission is checked inside the command, its default is `true`, so players need no grant.

Importance:
Administrators can restrict the command with a permission plugin.

Related code:
- `src/main/java/net/okocraft/togglebeaconparticle/ToggleBeaconParticle.java`
- `src/main/resources/plugin.yml`

### CB-003: Beacon effect without particles

Description:
When a beacon applies an effect to a player who hides the particles, `BeaconEffectEvent` (priority `HIGH`) replaces the effect with a copy without particles. The effect itself is unchanged. It applies to every effect of the pulse. The change reaches the player with the next pulse (every 80 ticks), and also changes the particles that other players see around that player.

Importance:
If it fails, the plugin has no effect.

Related code:
- `src/main/java/net/okocraft/togglebeaconparticle/ToggleBeaconParticle.java`

### CB-004: Persistence

Description:
The players who hide the particles are loaded from `plugins/ToggleBeaconParticle/players.txt` (one UUID per line) when the plugin is enabled and saved when it is disabled. Surrounding whitespace of a line is ignored. Lines that are not UUIDs, including lines that are not valid UTF-8, are logged as warnings and skipped; the other lines are still loaded. If the file cannot be read at all, it is left untouched when the plugin is disabled. The choice also survives a player's quit and rejoin.

Importance:
Without it every player would have to toggle again after each restart.

Related code:
- `src/main/java/net/okocraft/togglebeaconparticle/ToggleBeaconParticle.java`

## Platform Dependency Points

### DP-001: Beacon effect event

Platform:
Paper

Usage:
The plugin handles `com.destroystokyo.paper.event.block.BeaconEffectEvent` and calls `PotionEffect#withParticles(false)`.

Affected behaviors:
- CB-003

Regression risks:
- The event is renamed, moved, or no longer fired.
- `getPlayer()` or `setEffect` semantics change, or `withParticles(false)` stops clearing the flag.

Relevant APIs / concepts:
- `BeaconEffectEvent`
- `PotionEffect#withParticles`

Related code:
- `src/main/java/net/okocraft/togglebeaconparticle/ToggleBeaconParticle.java`

### DP-002: Vanilla beacon mechanics

Platform:
Minecraft

Usage:
The tests use a vanilla beacon (iron pyramid, `primary_effect`/`secondary_effect`) as the stimulus and read the flags of the effect it applies.

Affected behaviors:
- CB-003

Regression risks:
- The flag format of the effect packet, the effect-particle metadata, or the re-application of effects by the beacon changes.

Relevant APIs / concepts:
- beacon block entity, mob effect flags (ambient, particles, icon)

Related code:
- `src/main/java/net/okocraft/togglebeaconparticle/ToggleBeaconParticle.java`

### DP-003: Command registration and default permission

Platform:
Paper | Bukkit API

Usage:
The command and its alias are declared in `plugin.yml` and handled by `JavaPlugin#onCommand`; the permission `togglebeaconparticle.command` defaults to `true`.

Affected behaviors:
- CB-001
- CB-002

Regression risks:
- The alias or the default permission is not applied.

Relevant APIs / concepts:
- `plugin.yml` commands and permissions, `CommandSender#hasPermission`

Related code:
- `src/main/resources/plugin.yml`
- `src/main/java/net/okocraft/togglebeaconparticle/ToggleBeaconParticle.java`

### DP-004: Plugin lifecycle and data file

Platform:
Paper | Bukkit API

Usage:
`onEnable` loads and `onDisable` saves `players.txt` in the plugin data folder.

Affected behaviors:
- CB-004

Regression risks:
- The file is not written on a graceful stop or not read on start.

Relevant APIs / concepts:
- `JavaPlugin#onEnable`, `JavaPlugin#onDisable`, `getDataFolder`

Related code:
- `src/main/java/net/okocraft/togglebeaconparticle/ToggleBeaconParticle.java`

### DP-005: Plugin metadata and loading

Platform:
Paper | Bukkit API

Usage:
`plugin.yml` declares the main class, `api-version` and Folia support.

Affected behaviors:
- CB-001
- CB-002
- CB-003
- CB-004

Regression risks:
- The plugin fails to enable.

Relevant APIs / concepts:
- `plugin.yml`, plugin lifecycle

Related code:
- `src/main/resources/plugin.yml`

## Baseline Smoke Tests

Beacon cases use an iron pyramid with a beacon at (11,-60,11) and bots that are not operators. The effect a bot receives after a command is the first `entity_effect` packet received after the plugin's reply to the command (at most two pulses later); no packet is a failure.

### OP-000: ToggleBeaconParticle enables and a player can join

Purpose:
Verify that the plugin enables on the current Paper runtime and that a player can join.

Pass criteria:
- The server log shows ToggleBeaconParticle enabled once and Alice joining.
- No error mentioning ToggleBeaconParticle, and no error from the player's join, appears in the server log.

Covers:
- DP-005

### BT-001: /tbp turns the particles of a player's beacon effect off and on again

Purpose:
Verify the main feature: a player who toggles off gets the beacon effect without particles, another player in the same beacon still gets them, and toggling again restores them.

Setup:
1. Log in players A and B (no grant, not operators), both in range of one beacon.

Operation:
1. Wait for the first pulse (the control: both have particles).
2. A runs `/tbp`; wait for the next pulse.
3. A runs `/togglebeaconparticle extra`; wait for the next pulse.

Pass criteria:
- The first pulse gives A and B the same effect with particles, and B sees particles around A.
- After step 2 A is told the particles are turned off, A's effect has no particles (the other flags and the effect equal B's), B's effect in the same pulse has particles, and B sees no particles around A.
- After step 3 A is told they are turned on, A's effect has particles and B sees particles around A again.

Covers:
- CB-001
- CB-003
- DP-001
- DP-002
- DP-003

### BT-002: The console is refused, and the permission decides who can toggle

Purpose:
Verify that the console cannot toggle, that a denied permission blocks the toggle, and that granting it works.

Setup:
1. Log in A and B in range of a beacon; deny A's `togglebeaconparticle.command` through LuckPerms.

Operation:
1. The console runs `tbp` and `execute as B run tbp`.
2. A runs `/tbp`; wait for a pulse.
3. Grant A the permission and run `/tbp` again (the control).
4. B runs `/tbp` (the control of the console's silence).

Pass criteria:
- The console is told "This command can only be executed by the player." both times.
- A is told she lacks the permission; the next pulse still gives A and B particles. B received no message from the console commands (control: B's own `/tbp` in step 4 is answered with "turned off").
- After the grant A is told the particles are turned off and her next effect has no particles.

Covers:
- CB-002
- CB-001
- DP-003

### BT-003: Every effect of a pulse loses its particles

Purpose:
Verify that primary and secondary effects of a level 4 beacon are both changed.

Setup:
1. Build a level 4 pyramid with speed and regeneration; A and B in range.

Operation:
1. Wait for the first pulse (the control).
2. A runs `/tbp`; wait for the next pulse.

Pass criteria:
- Both players first get the same two effects with particles.
- After `/tbp` A still gets both effects, none with particles; B's both effects keep particles.

Covers:
- CB-003
- DP-001
- DP-002

### BT-004: The choice survives a rejoin and a graceful restart

Purpose:
Verify that the state is kept per player across quit/rejoin and across a restart, and that the file reflects it.

Setup:
1. Log in A, B and C. A turns the particles off; C turns them off and on again; B never toggles.

Operation:
1. A quits and rejoins; the stored effects are cleared; wait for a pulse.
2. Stop the server gracefully and read `players.txt`.
3. Start it again with the same world, rejoin, clear the stored effects, wait for a pulse.

Pass criteria:
- After the rejoin and after the restart only A's new effect has no particles.
- The file holds A's UUID and neither B's nor C's.

Covers:
- CB-004
- CB-001
- DP-004

### BT-005: A hand-edited players.txt is loaded

Purpose:
Verify that `players.txt` is read at start and that lines that are not UUIDs are only warnings.

Setup:
1. Before the start, `players.txt` holds `not-a-uuid`, A's UUID and E's UUID, in this order. Log in A, B (not listed) and E.

Operation:
1. Build a beacon and wait for a pulse.

Pass criteria:
- The bad line is logged as an `Invalid uuid:` warning and the plugin stays enabled.
- A's and E's effects have no particles (both are listed after the bad line), B's has.

Covers:
- CB-004
- DP-004

### BT-006: UUIDs with surrounding whitespace in players.txt are trimmed

Purpose:
Verify that a hand-edited entry with leading or trailing whitespace is loaded and not dropped.

Setup:
1. Before the start, `players.txt` holds A's UUID with leading spaces and E's UUID with a trailing tab and space, separated by CRLF. Log in A, B (not listed) and E.

Operation:
1. Build a beacon and wait for a pulse.

Pass criteria:
- A's and E's effects have no particles, B's has.
- No `Invalid uuid:` warning is logged (control: the previous criterion, which shows the entries were loaded).

Covers:
- CB-004
- DP-004

### BT-007: A line that is not valid UTF-8 is skipped and the other entries are kept

Purpose:
Verify that malformed bytes in `players.txt` neither disable the plugin nor lose the other entries.

Setup:
1. Stop the server, then write `players.txt` with A's UUID, a line of bytes that are not UTF-8, and E's UUID, in this order. Start it again with the same world and log in A, B (not listed) and E.

Operation:
1. Build a beacon and wait for a pulse.
2. Stop the server gracefully and read `players.txt`.

Pass criteria:
- One `Invalid uuid:` warning is logged, the plugin is enabled and not disabled.
- A's and E's effects have no particles (the entries before and after the bad line), B's has.
- The file after the shutdown still holds A's and E's UUIDs and not B's.

Covers:
- CB-004
- DP-004

## Not Automated

- That the client draws no particles (a bot has no renderer; the client protocol is translated by ViaVersion).
- The `IOException` branches of saving, a crash or kill of the server, Folia, tab completion, and other plugins that change the effect after priority `HIGH`.
- Message colors (a bot would have to parse the JSON component).
- Saving only in `onDisable` is intended: a toggle is written when the plugin is disabled, so a crash or kill of the server loses the toggles made since the start. This is a known limitation, not automated (the harness only stops gracefully).
- `saveHiding` copies the synchronized set inside `synchronized`, so a toggle racing with the shutdown cannot cause a `ConcurrentModificationException`. The race needs a toggle during `onDisable`, which a bot cannot time deterministically, so it is not tested.
- A `players.txt` that cannot be read at all (`IOException`) is left untouched by `onDisable`; this needs an unreadable file, which is not reliable on CI (root) and is not tested.

## Conditional Test Areas

### CT-001: Beacon and effect semantics

Trigger:
A Minecraft or Paper update changes beacon effects, the effect packet flags, or `BeaconEffectEvent`.

Related dependency points:
- DP-001
- DP-002

Possible regressions:
- The particle flag no longer reaches the client or the observers.
