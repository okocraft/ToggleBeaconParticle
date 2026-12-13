import { scenario } from "@okocraft/paper-e2e";
import {
  beaconBot,
  buildBeacon,
  gatherAtBeacon,
  effectTypes,
  hidesParticles,
  pulseAfter,
  sameEffects,
  samePulse,
  showsParticles,
  tbp,
} from "./support.ts";

/** A level 4 beacon with a secondary effect gives two effects per pulse. */
const EFFECTS_PER_PULSE = 2;

export default scenario({
  id: "BT-003",
  title: "Every effect of a pulse loses its particles, primary and secondary",
  bots: [beaconBot("Alice"), beaconBot("Bob")],
  setupCommands: ["minecraft:gamerule show_advancement_messages false"],
  async run(env, t) {
    const [alice, bob] = [env.bot("Alice"), env.bot("Bob")];
    await gatherAtBeacon(env, "Alice", "Bob");
    await buildBeacon(env, 4);

    const [baseA, baseB] = [
      await pulseAfter(env, alice, 0, EFFECTS_PER_PULSE),
      await pulseAfter(env, bob, 0, EFFECTS_PER_PULSE),
    ];
    t.check({
      key: "baseline",
      title: "Both players get the primary and the secondary effect with particles",
      observed: { alice: baseA, bob: baseB },
      expect: {
        "Alice gets two different effects":
          new Set(baseA.map((e) => e.effectId)).size === EFFECTS_PER_PULSE,
        "Bob gets the same two effects": effectTypes(baseA) === effectTypes(baseB),
        "all of Alice's effects show particles": showsParticles(baseA),
        "all of Bob's effects show particles": showsParticles(baseB),
      },
    });

    await t.step("Alice runs /tbp", async () => {
      const repliedAt = await tbp(env, alice);
      const [a, b] = [
        await pulseAfter(env, alice, repliedAt, EFFECTS_PER_PULSE),
        await pulseAfter(env, bob, repliedAt, EFFECTS_PER_PULSE),
      ];
      t.check({
        key: "both-hidden",
        title: "After /tbp both of Alice's effects have no particles and Bob's keep them",
        observed: { alice: a, bob: b },
        expect: {
          "Alice still gets both effects": effectTypes(a) === effectTypes(baseA),
          "Bob's effects equal Alice's apart from the particles, in the same pulse":
            sameEffects(a, b) && samePulse(a, b),
          "none of Alice's effects shows particles": hidesParticles(a),
          "Bob still gets both effects": effectTypes(b) === effectTypes(baseA),
          "all of Bob's effects show particles": showsParticles(b),
        },
      });
    });
  },
});
