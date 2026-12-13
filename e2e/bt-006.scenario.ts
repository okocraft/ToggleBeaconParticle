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

/** Time to let a late log line show up. */
const LOG_WINDOW_MS = 1_000;

export default scenario({
  id: "BT-006",
  title: "UUIDs with surrounding whitespace in players.txt are trimmed and loaded",
  bots: [beaconBot("Alice"), beaconBot("Bob"), beaconBot("Erin")],
  setupCommands: ["minecraft:gamerule show_advancement_messages false"],
  files: {
    "plugins/ToggleBeaconParticle/players.txt": [
      `  ${offlineUuid("Alice")}`,
      `${offlineUuid("Erin")}\t `,
    ].join("\r\n"),
  },
  async run(env, t) {
    await gatherAtBeacon(env, "Alice", "Bob", "Erin");
    await buildBeacon(env, 1);
    const [a, b, e] = [
      await pulseAfter(env, env.bot("Alice"), 0),
      await pulseAfter(env, env.bot("Bob"), 0),
      await pulseAfter(env, env.bot("Erin"), 0),
    ];
    t.check({
      key: "loaded",
      title: "Players listed with leading or trailing whitespace get no particles; others do",
      observed: {
        alice: a,
        bob: b,
        erin: e,
        warnings: env.server.lines.filter((l) => l.includes("Invalid uuid:")),
      },
      expect: {
        "Alice (leading spaces, CRLF line) has no particles": hidesParticles(a),
        "Erin (trailing tab and space) has no particles": hidesParticles(e),
        "Bob (not listed, the control) still has particles": showsParticles(b),
      },
    });
    await t.checkAbsent({
      key: "no-warning",
      title: "The padded lines are not reported as invalid",
      control: "loaded",
      window: {
        ms: LOG_WINDOW_MS,
        reason: "the warning is logged while the file is read, before the players join",
      },
      observe: () => ({ warnings: env.server.lines.filter((l) => l.includes("Invalid uuid:")) }),
      expect: ({ warnings }) => ({ "no Invalid uuid warning is logged": warnings.length === 0 }),
    });
  },
});
