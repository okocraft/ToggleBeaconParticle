import { scenario } from "@okocraft/paper-e2e";
import {
  beaconBot,
  buildBeacon,
  gatherAtBeacon,
  effectsOf,
  hidesParticles,
  PULSE_TIMEOUT_MS,
  pulseAfter,
  REPLY_TIMEOUT_MS,
  showsParticles,
  tbp,
} from "./support.ts";

const PLAYER_ONLY = "This command can only be executed by the player.";
const NO_PERMISSION = "You don't have the permission to execute this command.";
const NODE = "togglebeaconparticle.command";

/** Chat is sent synchronously by the command; a message that did not arrive in this time will not. */
const NO_MESSAGE_WINDOW_MS = 500;

/** How often the grant of a permission is retried until the server has applied it. */
const GRANT_ATTEMPTS = 10;

export default scenario({
  id: "BT-002",
  title: "The console is refused, and the permission decides who can toggle",
  bots: [beaconBot("Alice"), beaconBot("Bob")],
  setupCommands: ["minecraft:gamerule show_advancement_messages false"],
  async run(env, t) {
    const [alice, bob] = [env.bot("Alice"), env.bot("Bob")];
    await gatherAtBeacon(env, "Alice", "Bob");
    await buildBeacon(env, 1);
    await env.permission("Alice", NODE, "false");
    // The first pulse is the baseline of the two players.
    const [baseA, baseB] = [await pulseAfter(env, alice, 0), await pulseAfter(env, bob, 0)];
    t.check({
      key: "baseline",
      title: "Both players get the beacon effect with particles",
      observed: { alice: baseA, bob: baseB },
      expect: {
        "Alice's effect shows particles": showsParticles(baseA),
        "Bob's effect shows particles": showsParticles(baseB),
      },
    });

    await t.step("the console runs tbp and execute as Bob run tbp", async () => {
      bob.clear();
      const first = await env.server.runUntil("tbp", /only be executed/, REPLY_TIMEOUT_MS);
      const second = await env.server.runUntil(
        "execute as Bob run tbp",
        /only be executed/,
        REPLY_TIMEOUT_MS,
      );
      t.check({
        key: "console",
        title: "The console is told the command is for players, also through execute as",
        observed: { tbp: first, executeAs: second },
        expect: {
          "tbp is refused": first.some((l) => l.includes(PLAYER_ONLY)),
          "execute as Bob run tbp is refused too": second.some((l) => l.includes(PLAYER_ONLY)),
        },
      });
      await t.checkAbsent({
        key: "console-silent",
        title: "The refused console commands send Bob no message",
        control: "bob-reply",
        window: {
          ms: NO_MESSAGE_WINDOW_MS,
          reason: "a reply to a command is sent synchronously by the command",
        },
        observe: () => ({ bob: bob.received().messages }),
        expect: ({ bob: messages }) => ({ "Bob received nothing": messages.length === 0 }),
      });
    });

    await t.step("Alice, whose permission is denied, runs /tbp", async () => {
      const repliedAt = await tbp(env, alice);
      t.check({
        key: "denied",
        title: "A denied player gets the permission message",
        observed: { alice: alice.received().messages },
        expect: {
          "Alice is told she lacks the permission": alice.messages.some((m) =>
            m.text.includes(NO_PERMISSION),
          ),
        },
      });
      await t.checkAbsent({
        key: "not-toggled",
        title: "The refused commands toggled nobody: both players still get particles",
        control: "granted",
        window: {
          ms: PULSE_TIMEOUT_MS,
          reason: "a toggle would show in the first beacon pulse, at most two pulses away",
        },
        observe: () => ({
          alice: effectsOf(alice).filter((e) => e.at > repliedAt),
          bob: effectsOf(bob).filter((e) => e.at > repliedAt),
        }),
        expect: ({ alice: ea, bob: eb }) => ({
          "Alice's effect still shows particles": showsParticles(ea),
          "Bob's effect still shows particles": showsParticles(eb),
        }),
      });
    });

    await t.step("Alice is granted the permission and runs /tbp", async () => {
      await env.permission("Alice", NODE, "true");
      // The grant may need a moment to reach the online player: a refused /tbp changes nothing, so retry.
      let repliedAt = 0;
      for (let attempt = 0; attempt < GRANT_ATTEMPTS; attempt++) {
        repliedAt = await tbp(env, alice);
        if (!alice.messages.some((m) => m.text.includes(NO_PERMISSION))) break;
      }
      const a = await pulseAfter(env, alice, repliedAt);
      t.check({
        key: "granted",
        title: "With the permission granted, /tbp works (the control of the refusals)",
        observed: { alice: { messages: alice.received().messages, effects: a } },
        expect: {
          "Alice is told the particles are turned off": alice.messages.some((m) =>
            m.text.includes("turned off"),
          ),
          "Alice's effect has no particles": hidesParticles(a),
        },
      });
    });

    await t.step("Bob, who has the default permission, runs /tbp", async () => {
      await tbp(env, bob);
      t.check({
        key: "bob-reply",
        title: "Bob receives the plugin's reply to his own command (the control of the silence)",
        observed: { bob: bob.received().messages },
        expect: {
          "Bob is told the particles are turned off": bob.messages.some((m) =>
            m.text.includes("Beacon effect particle turned off"),
          ),
        },
      });
    });
  },
});
