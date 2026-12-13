import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import { scenario } from "@okocraft/paper-e2e";
import {
  beaconBot,
  buildBeacon,
  gatherAtBeacon,
  hidesParticles,
  offlineUuid,
  pulseAfter,
  showsParticles,
} from "./support.ts";

/** Bytes that are not valid UTF-8 (0xFF never occurs in UTF-8). */
const MALFORMED = Buffer.from([0xff, 0xfe, 0xfd]);

export default scenario({
  id: "BT-007",
  title: "A line that is not valid UTF-8 in players.txt is skipped; the other entries are kept",
  bots: [beaconBot("Alice"), beaconBot("Bob"), beaconBot("Erin")],
  setupCommands: ["minecraft:gamerule show_advancement_messages false"],
  async run(env, t) {
    const path = `${env.server.dir}/plugins/ToggleBeaconParticle/players.txt`;
    await t.step("the server is stopped and players.txt gets a malformed line", async () => {
      await env.stop();
      // The folder is missing when the plugin is not installed (control run).
      mkdirSync(dirname(path), { recursive: true });
      writeFileSync(
        path,
        Buffer.concat([
          Buffer.from(`${offlineUuid("Alice")}\n`),
          MALFORMED,
          Buffer.from(`\n${offlineUuid("Erin")}\n`),
        ]),
      );
    });

    await t.step("the server starts, the players join and a beacon pulses", async () => {
      await env.start({ fresh: false });
      await env.join(...["Alice", "Bob", "Erin"].map(beaconBot));
      await gatherAtBeacon(env, "Alice", "Bob", "Erin");
      // The log also holds the first start and its shutdown: look only at the second start.
      const enabledAt = env.server.lines.findLastIndex((l) =>
        l.includes("Enabling ToggleBeaconParticle"),
      );
      const lines = env.server.lines.slice(Math.max(enabledAt, 0));
      const warnings = lines.filter((l) => l.includes("Invalid uuid:"));
      t.check({
        key: "warning",
        title: "The malformed line is a warning and the plugin stays enabled",
        observed: {
          enabledAt,
          pluginLines: lines.filter((l) => l.includes("[ToggleBeaconParticle]")),
        },
        expect: {
          "the plugin was enabled": enabledAt >= 0,
          "one Invalid uuid warning is logged": warnings.length === 1,
          "it is a warning, not an error": warnings.every((l) => l.includes("WARN")),
          "the plugin was not disabled": !lines.some((l) =>
            l.includes("Disabling ToggleBeaconParticle"),
          ),
        },
      });
      await buildBeacon(env, 1);
      const [a, b, e] = [
        await pulseAfter(env, env.bot("Alice"), 0),
        await pulseAfter(env, env.bot("Bob"), 0),
        await pulseAfter(env, env.bot("Erin"), 0),
      ];
      t.check({
        key: "loaded",
        title: "The entries before and after the malformed line are loaded; others are not",
        observed: { alice: a, bob: b, erin: e },
        expect: {
          "Alice (before the bad line) has no particles": hidesParticles(a),
          "Erin (after the bad line) has no particles": hidesParticles(e),
          "Bob (not listed, the control) still has particles": showsParticles(b),
        },
      });
    });

    await t.step("the server is stopped gracefully", async () => {
      await env.stop();
      const file = readFileSync(path, "utf8");
      t.check({
        key: "file",
        title: "players.txt still holds both valid entries after the shutdown",
        observed: { file },
        expect: {
          "Alice's UUID is in the file": file.split(/\r?\n/).includes(offlineUuid("Alice")),
          "Erin's UUID is in the file": file.split(/\r?\n/).includes(offlineUuid("Erin")),
          "Bob's UUID is not in the file": !file.includes(offlineUuid("Bob")),
        },
      });
    });
  },
});
