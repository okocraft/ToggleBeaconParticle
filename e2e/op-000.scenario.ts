import { scenario } from "@okocraft/paper-e2e";

/** A failure after the enable line would be logged within this time. */
const LATE_ERROR_WINDOW_MS = 1_000;

export default scenario({
  id: "OP-000",
  title: "ToggleBeaconParticle enables and a player can join",
  bots: ["Alice"],
  async run(env, t) {
    const logged = () =>
      env.server.lines.filter((line) =>
        /\[ToggleBeaconParticle\]|ToggleBeaconParticle v\d/.test(line),
      );
    t.check({
      key: "enabled",
      title: "ToggleBeaconParticle is enabled and a player joined",
      observed: { pluginLines: logged(), bot: env.bot("Alice").username },
      expect: {
        "the plugin was enabled once":
          logged().filter((l) => l.includes("Enabling ToggleBeaconParticle")).length === 1,
        "Alice joined the server": env.server.lines.some((l) =>
          l.includes("Alice joined the game"),
        ),
      },
    });
    await t.checkAbsent({
      key: "no-failure",
      title: "ToggleBeaconParticle logs no error and is not disabled again",
      control: "enabled",
      window: {
        ms: LATE_ERROR_WINDOW_MS,
        reason: "a failure would be logged within this window",
      },
      observe: () => ({ pluginLines: logged() }),
      expect: ({ pluginLines }) => ({
        "no plugin line is an error": pluginLines.every((line) => !/\b(ERROR|SEVERE)\b/.test(line)),
        "the plugin is not disabled": pluginLines.every(
          (line) => !line.includes("Disabling ToggleBeaconParticle"),
        ),
      }),
    });
  },
});
