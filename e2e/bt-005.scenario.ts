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

const BAD_LINE = "not-a-uuid";

export default scenario({
  id: "BT-005",
  title: "A hand-edited players.txt is loaded; lines that are not UUIDs are only warnings",
  bots: [beaconBot("Alice"), beaconBot("Bob"), beaconBot("Erin")],
  setupCommands: ["minecraft:gamerule show_advancement_messages false"],
  files: {
    "plugins/ToggleBeaconParticle/players.txt": [
      BAD_LINE,
      offlineUuid("Alice"),
      offlineUuid("Erin"),
    ].join("\n"),
  },
  async run(env, t) {
    await gatherAtBeacon(env, "Alice", "Bob", "Erin");
    const warnings = env.server.lines.filter((l) => l.includes("Invalid uuid:"));
    t.check({
      key: "warnings",
      title: "A line that is not a UUID is logged as a warning and the plugin stays enabled",
      observed: {
        warnings,
        pluginLines: env.server.lines.filter((l) =>
          /\[ToggleBeaconParticle\]|ToggleBeaconParticle v\d/.test(l),
        ),
      },
      expect: {
        "the bad line is warned about": warnings.some((l) =>
          l.includes(`Invalid uuid: ${BAD_LINE}`),
        ),
        "they are warnings, not errors": warnings.every((l) => l.includes("WARN")),
        "the plugin was not disabled": !env.server.lines.some((l) =>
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
      title: "The listed players, also the ones after the bad line, get no particles; others do",
      observed: { alice: a, bob: b, erin: e },
      expect: {
        "Alice (listed after the bad line) has no particles": hidesParticles(a),
        "Erin (after the bad line) has no particles": hidesParticles(e),
        "Bob (not listed) still has particles": showsParticles(b),
      },
    });
  },
});
