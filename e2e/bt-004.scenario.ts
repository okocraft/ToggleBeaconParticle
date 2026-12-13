import { existsSync, readFileSync } from "node:fs";
import { scenario } from "@okocraft/paper-e2e";
import {
  beaconBot,
  buildBeacon,
  gatherAtBeacon,
  hidesParticles,
  pulseAfter,
  showsParticles,
  tbp,
} from "./support.ts";

const NAMES = ["Alice", "Bob", "Carol"] as const;

export default scenario({
  id: "BT-004",
  title: "The choice survives a rejoin and a graceful restart, and is stored in players.txt",
  bots: NAMES.map(beaconBot),
  setupCommands: ["minecraft:gamerule show_advancement_messages false"],
  async run(env, t) {
    await gatherAtBeacon(env, ...NAMES);
    await buildBeacon(env, 1);
    /** The player runs /tbp; returns the messages the plugin answered with. */
    const toggle = async (name: string): Promise<string[]> => {
      const bot = env.bot(name);
      await tbp(env, bot);
      return bot.received().messages;
    };
    /**
     * Clears the effects of all players, then waits for the next pulse: the pulse then adds the
     * effect anew, so its flags come from the plugin's handler for sure.
     */
    const freshPulses = async () => {
      env.server.command("effect clear @a");
      const since = Date.now();
      return Object.fromEntries(
        await Promise.all(
          NAMES.map(async (n) => [n, await pulseAfter(env, env.bot(n), since)] as const),
        ),
      );
    };
    const uuids = () =>
      Object.fromEntries(
        NAMES.map((n) => [
          n,
          /UUID of player (\S+) is (\S+)/.exec(
            env.server.lines.find((l) => l.includes(`UUID of player ${n} is`)) ?? "",
          )?.[2],
        ]),
      );

    const [alice, carolOff, carolOn] = [
      await toggle("Alice"),
      await toggle("Carol"),
      await toggle("Carol"),
    ];
    t.check({
      key: "toggled",
      title: "Alice turns the particles off, and Carol turns them off and on again",
      observed: { alice, carolOff, carolOn },
      expect: {
        "Alice is told they are turned off": alice.some((m) => m.includes("turned off")),
        "Carol is told they are turned off": carolOff.some((m) => m.includes("turned off")),
        "Carol is told they are turned on": carolOn.some((m) => m.includes("turned on")),
      },
    });

    await t.step("Alice quits and joins again", async () => {
      await env.bot("Alice").quit();
      await env.join(beaconBot("Alice"));
      await gatherAtBeacon(env, ...NAMES);
      const p = await freshPulses();
      t.check({
        key: "rejoin",
        title: "After rejoining without a restart Alice's new beacon effect still has no particles",
        observed: { alice: p["Alice"], bob: p["Bob"], carol: p["Carol"] },
        expect: {
          "Alice's effect has no particles": hidesParticles(p["Alice"] ?? []),
          "Bob's effect shows particles": showsParticles(p["Bob"] ?? []),
          "Carol's effect shows particles": showsParticles(p["Carol"] ?? []),
        },
      });
    });

    let file = "";
    await t.step("the server is stopped gracefully", async () => {
      await env.stop();
      const path = `${env.server.dir}/plugins/ToggleBeaconParticle/players.txt`;
      file = existsSync(path) ? readFileSync(path, "utf8") : "";
      const ids = uuids();
      t.check({
        key: "file",
        title: "players.txt holds only the player who hides the particles",
        observed: { file, fileExists: existsSync(path), uuids: ids },
        expect: {
          "Alice's UUID is in the file":
            ids["Alice"] !== undefined && file.split(/\r?\n/).includes(ids["Alice"]),
          "Bob's UUID is not in the file": ids["Bob"] !== undefined && !file.includes(ids["Bob"]),
          "Carol's UUID (toggled off and on) is not in the file":
            ids["Carol"] !== undefined && !file.includes(ids["Carol"]),
        },
      });
    });

    await t.step("the server starts again with the same world and players join", async () => {
      await env.start({ fresh: false });
      await env.join(...NAMES.map(beaconBot));
      await gatherAtBeacon(env, ...NAMES);
      const p = await freshPulses();
      t.check({
        key: "restart",
        title: "After the restart Alice still gets no particles, and the others do",
        observed: { alice: p["Alice"], bob: p["Bob"], carol: p["Carol"] },
        expect: {
          "Alice's effect has no particles": hidesParticles(p["Alice"] ?? []),
          "Bob's effect shows particles": showsParticles(p["Bob"] ?? []),
          "Carol's effect shows particles": showsParticles(p["Carol"] ?? []),
        },
      });
    });
  },
});
