import { createHash } from "node:crypto";
import type { E2eEnv, TestBot } from "@okocraft/paper-e2e";

/** The packets a beacon pulse and its observers are made of: the effect and the effect-particle metadata. */
export const BEACON_PACKETS = /entity_effect|entity_metadata/;

/** A bot that records the packets a beacon pulse is made of. */
export function beaconBot(username: string) {
  return { username, recordPackets: BEACON_PACKETS };
}

/** The "show particles" bit of the `flags` of an `entity_effect` packet. */
export const FLAG_PARTICLES = 0x02;

/** A beacon applies its effects every 80 ticks (4 s): two pulses plus a margin for a slow tick. */
export const PULSE_TIMEOUT_MS = 12_000;

/** All beacons apply their effects in the same tick, so one pulse reaches the bots within this time. */
export const SAME_PULSE_MS = 1_000;

/** The server sends the entity metadata of a tracked player within a few ticks of a change. */
export const METADATA_TIMEOUT_MS = 3_000;

/** Time for a command's reply (sent synchronously) and for the server's answer to the console. */
export const REPLY_TIMEOUT_MS = 3_000;

export const BEACON = { x: 11, y: -60, z: 11 } as const;

/**
 * Puts the players next to the beacon site. Bots join at a random spot within 10 blocks of the
 * world spawn, and a level 1 beacon only reaches players within 20 blocks of it, so a player who
 * joins at the far side of the spawn is out of range and never gets an effect.
 */
export async function gatherAtBeacon(
  env: E2eEnv,
  first: string,
  ...others: string[]
): Promise<void> {
  await env.teleport(first, BEACON.x + 3.5, BEACON.y, BEACON.z + 0.5);
  await env.gather(first, ...others);
}

/**
 * Builds a beacon in the flat test world: an iron pyramid of `levels` layers (3x3 at the top, 9x9
 * for level 4) under a beacon whose primary effect is speed and secondary is regeneration.
 */
export async function buildBeacon(env: E2eEnv, levels: 1 | 4): Promise<void> {
  for (let layer = 1; layer <= levels; layer++) {
    const half = layer; // layer 1 is 3x3 (half-width 1), layer 4 is 9x9 (half-width 4)
    await env.fill(
      [BEACON.x - half, BEACON.y - layer, BEACON.z - half],
      [BEACON.x + half, BEACON.y - layer, BEACON.z + half],
      "iron_block",
    );
  }
  await env.setBlock(BEACON.x, BEACON.y, BEACON.z, "beacon");
  const secondary = levels === 4 ? ',secondary_effect:"minecraft:regeneration"' : "";
  await env.server.run(
    `data merge block ${BEACON.x} ${BEACON.y} ${BEACON.z} {primary_effect:"minecraft:speed"${secondary}}`,
    REPLY_TIMEOUT_MS,
  );
}

/** One `entity_effect` packet a bot received about itself. */
export interface Effect {
  readonly at: number;
  readonly effectId: number;
  readonly amplifier: number;
  readonly duration: number;
  readonly flags: number;
}

/** The effects a bot received about itself since its buffer was cleared. */
export function effectsOf(bot: TestBot): Effect[] {
  const self = bot.entityIdOf(bot.username);
  return bot.packets
    .filter((p) => p.name === "entity_effect")
    .map((p) => ({ at: p.at, ...(p.data as Omit<Effect, "at"> & { entityId: number }) }))
    .filter((p) => (p as { entityId: number }).entityId === self)
    .map(({ at, effectId, amplifier, duration, flags }) => ({
      at,
      effectId,
      amplifier,
      duration,
      flags,
    }));
}

/**
 * Waits for the first beacon pulse that reaches `bot` after `since` (a timestamp, usually the
 * reply to a command) and returns its `count` effects; fewer (or none) when the pulse did not
 * arrive, which the caller's check reports as a failure.
 */
export async function pulseAfter(
  env: E2eEnv,
  bot: TestBot,
  since: number,
  count = 1,
): Promise<Effect[]> {
  const pulse = () => {
    const later = effectsOf(bot).filter((e) => e.at > since);
    const first = later[0];
    return first === undefined ? [] : later.filter((e) => e.at - first.at < SAME_PULSE_MS);
  };
  await env.waitUntil(() => pulse().length >= 1, PULSE_TIMEOUT_MS);
  await env.waitUntil(() => pulse().length >= count, SAME_PULSE_MS);
  return pulse();
}

/** The plugin's answers to the command: the toggle message or the permission refusal. */
const PLUGIN_REPLY = /Beacon effect particle turned|You don't have the permission/;

/** Whether the bot received the plugin's answer (not some other chat line). */
export function hasReply(bot: TestBot): boolean {
  return bot.messages.some((m) => PLUGIN_REPLY.test(m.text));
}

/** The time of the plugin's answer to the bot's command, or 0 when there is none. */
export function lastReplyAt(bot: TestBot): number {
  return bot.messages.findLast((m) => PLUGIN_REPLY.test(m.text))?.at ?? 0;
}

/** Sends `command` as the bot and waits for the plugin's answer; returns when the answer arrived. */
export async function tbp(env: E2eEnv, bot: TestBot, command = "/tbp"): Promise<number> {
  await env.act(() => bot.chat(command), {
    until: () => hasReply(bot),
    timeoutMs: REPLY_TIMEOUT_MS,
  });
  return lastReplyAt(bot);
}

/** Whether two pulses reached the bots in the same tick. */
export function samePulse(a: readonly Effect[], b: readonly Effect[]): boolean {
  const [x, y] = [a[0], b[0]];
  return x !== undefined && y !== undefined && Math.abs(x.at - y.at) < SAME_PULSE_MS;
}

/** Whether two pulses carry the same effects apart from the particle flag. */
export function sameEffects(a: readonly Effect[], b: readonly Effect[]): boolean {
  const [x, y] = [
    a.toSorted((p, q) => p.effectId - q.effectId),
    b.toSorted((p, q) => p.effectId - q.effectId),
  ];
  return x.length > 0 && x.length === y.length && x.every((e, i) => sameExceptParticles(e, y[i]));
}

/** Whether every effect has the particle flag set. */
export function showsParticles(effects: readonly Effect[]): boolean {
  return effects.length > 0 && effects.every((e) => (e.flags & FLAG_PARTICLES) !== 0);
}

/** Whether every effect has the particle flag cleared (and there is at least one). */
export function hidesParticles(effects: readonly Effect[]): boolean {
  return effects.length > 0 && effects.every((e) => (e.flags & FLAG_PARTICLES) === 0);
}

/** Whether `a` is the same effect as `b` apart from the particle flag. */
export function sameExceptParticles(a: Effect | undefined, b: Effect | undefined): boolean {
  return (
    a !== undefined &&
    b !== undefined &&
    a.effectId === b.effectId &&
    a.amplifier === b.amplifier &&
    a.duration > 0 &&
    a.duration === b.duration &&
    (a.flags & ~FLAG_PARTICLES) === (b.flags & ~FLAG_PARTICLES)
  );
}

/**
 * The particle list of `target`'s effects as `observer` last received it (the particles other
 * players see around the target), or null when no update arrived since the buffer was cleared.
 */
export function particlesSeenAround(observer: TestBot, target: string): unknown[] | null {
  const id = observer.entityIdOf(target);
  const updates = observer.packets
    .filter((p) => p.name === "entity_metadata")
    .map(
      (p) =>
        p.data as { entityId: number; metadata: { key: number; type: string; value: unknown }[] },
    )
    .filter((d) => d.entityId === id)
    .flatMap((d) => d.metadata.filter((m) => m.type === "particles"));
  const last = updates.at(-1);
  return last === undefined ? null : (last.value as unknown[]);
}

/** The UUID the offline-mode test server gives a player name. */
export function offlineUuid(name: string): string {
  const bytes = createHash("md5").update(`OfflinePlayer:${name}`).digest();
  bytes[6] = (bytes[6]! & 0x0f) | 0x30;
  bytes[8] = (bytes[8]! & 0x3f) | 0x80;
  const hex = bytes.toString("hex");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

/** The distinct effect types of a pulse, sorted, as a comparable string. */
export function effectTypes(effects: readonly Effect[]): string {
  return [...new Set(effects.map((e) => e.effectId))].toSorted((x, y) => x - y).join();
}
