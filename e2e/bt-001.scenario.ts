import { scenario } from "@okocraft/paper-e2e";
import {
  beaconBot,
  buildBeacon,
  gatherAtBeacon,
  hidesParticles,
  METADATA_TIMEOUT_MS,
  particlesSeenAround,
  pulseAfter,
  sameEffects,
  samePulse,
  showsParticles,
  tbp,
} from "./support.ts";

export default scenario({
  id: "BT-001",
  title: "/tbp turns the particles of a player's beacon effect off and on again",
  bots: [beaconBot("Alice"), beaconBot("Bob")],
  setupCommands: ["minecraft:gamerule show_advancement_messages false"],
  async run(env, t) {
    const [alice, bob] = [env.bot("Alice"), env.bot("Bob")];
    await gatherAtBeacon(env, "Alice", "Bob");
    await buildBeacon(env, 1);
    const seenAroundAlice = () => particlesSeenAround(bob, "Alice");

    await t.step("both players receive the beacon effect with particles", async () => {
      const [a, b] = [await pulseAfter(env, alice, 0), await pulseAfter(env, bob, 0)];
      await env.waitUntil(() => (seenAroundAlice() ?? []).length > 0, METADATA_TIMEOUT_MS);
      t.check({
        key: "baseline",
        title: "Before any toggle, Alice and Bob get the same speed effect with particles",
        observed: { alice: a, bob: b, bobSeesAround: { alice: seenAroundAlice() } },
        expect: {
          "Alice's effect shows particles": showsParticles(a),
          "Bob's effect shows particles": showsParticles(b),
          "both got the same effect": sameEffects(a, b),
          "Bob sees particles around Alice": (seenAroundAlice() ?? []).length > 0,
        },
      });
    });

    await t.step("Alice runs /tbp", async () => {
      const repliedAt = await tbp(env, alice);
      const [a, b] = [
        await pulseAfter(env, alice, repliedAt),
        await pulseAfter(env, bob, repliedAt),
      ];
      await env.waitUntil(() => seenAroundAlice()?.length === 0, METADATA_TIMEOUT_MS);
      t.check({
        key: "off",
        title: "After /tbp, Alice is told it is off and her next beacon effect has no particles",
        observed: {
          alice: { messages: alice.received().messages, effects: a },
          bob: b,
          bobSeesAround: { alice: seenAroundAlice() },
        },
        expect: {
          "Alice is told the particles are turned off": alice.messages.some((m) =>
            m.text.includes("Beacon effect particle turned off"),
          ),
          "Alice's effect has no particles": hidesParticles(a),
          "it is the same effect as Bob's apart from the particles": sameEffects(a, b),
          "Bob's effect in the same pulse still shows particles":
            showsParticles(b) && samePulse(a, b),
          "Bob sees no particles around Alice": seenAroundAlice()?.length === 0,
        },
      });
    });

    await t.step("Alice runs /togglebeaconparticle with an extra argument", async () => {
      const repliedAt = await tbp(env, alice, "/togglebeaconparticle extra");
      const a = await pulseAfter(env, alice, repliedAt);
      await env.waitUntil(() => (seenAroundAlice() ?? []).length > 0, METADATA_TIMEOUT_MS);
      t.check({
        key: "on",
        title: "The full command name (extra argument ignored) turns the particles on again",
        observed: {
          alice: { messages: alice.received().messages, effects: a },
          bobSeesAround: { alice: seenAroundAlice() },
        },
        expect: {
          "Alice is told the particles are turned on": alice.messages.some((m) =>
            m.text.includes("Beacon effect particle turned on"),
          ),
          "Alice's effect shows particles again": showsParticles(a),
          "Bob sees particles around Alice again": (seenAroundAlice() ?? []).length > 0,
        },
      });
    });
  },
});
