// Staging for "The Day a Ship Exploded and Flattened a City" (Halifax, 6 Dec 1917):
// every value is a pure function of the frame number.
// World state: story returns p (0 = the cold morning of 6 December, 1 = the tree is lit
// a year later) and world.ships[0] (the Mont-Blanc), world.ships[1] (the Imo),
// world.ships[2] (the harbour wave) — each positioned per frame, or omitted to hide it.
// Timings: voice 385.5 s, 188 phrases (work/phrases.json), TOTAL 11,565 frames @30fps.
// Shot boundaries sit on phrase starts (work/PLAN.md has the full table).
// The disaster is tasteful, as in projects 6/7: the blast is light, smoke and ruin at a
// distance; no impacts on people are shown; the dead are a number the narrator carries.
import { clamp, lin, easeIn, easeInOut, easeOut, lerp, add3, camKeys, blinkAt, kick, q } from "./motion.js";
import {
  COLEMAN, LOVETT, SAILOR, CAPTAIN_FR, PILOT,
  HALIFAX_M, HALIFAX_M2, HALIFAX_W, HALIFAX_W2, SCHOOLKID, SCHOOLKID2,
  FIREMAN_1917, SOLDIER_1917, NURSE, OFFICIAL_1917,
} from "./castdefs.js";

export const TOTAL = 11565;

// ---- light presets -----------------------------------------------------------
const LP = {
  // a cold, bright December morning on the harbour
  morning: { az: 125, el: 21, sun: [1.05, 1.02, 0.95], amb: [0.38, 0.40, 0.48], gnd: [0.30, 0.30, 0.30], top: "#5d84b4", mid: "#a8c0da", hor: "#d4dde6", fog: [110, 1200], sat: 1.0, lift: [0.02, 0.022, 0.045], gain: [1, 1, 1], card: [1, 1, 1], cloud: [1, 1, 1], disc: 0 },
  // the same morning warmed by the burning ship
  fireglow: { az: 140, el: 16, sun: [1.30, 1.02, 0.70], amb: [0.36, 0.36, 0.44], gnd: [0.30, 0.28, 0.26], top: "#54749f", mid: "#9db2c9", hor: "#e8c9a0", fog: [100, 1100], sat: 1.02, lift: [0.025, 0.022, 0.04], gain: [1.02, 1, 0.97], card: [1.05, 0.98, 0.90], cloud: [1.02, 0.98, 0.94], disc: 0 },
  // the dispatch office: lamplit brick interior
  office: { az: 150, el: 26, sun: [0.72, 0.62, 0.46], amb: [0.30, 0.27, 0.22], gnd: [0.20, 0.18, 0.15], top: "#3a3f4c", mid: "#5a5348", hor: "#7a6a52", fog: [26, 280], sat: 0.95, lift: [0.03, 0.026, 0.02], gain: [1, 1, 1], card: [0.88, 0.82, 0.76], cloud: [0.7, 0.66, 0.6], disc: 0 },
  // the blizzard: flat white light, close fog
  snow: { az: 110, el: 30, sun: [0.95, 0.98, 1.05], amb: [0.46, 0.48, 0.53], gnd: [0.34, 0.35, 0.38], top: "#8fa4ba", mid: "#c3cfdb", hor: "#e8edf2", fog: [55, 650], sat: 0.72, lift: [0.05, 0.052, 0.06], gain: [1, 1, 1], card: [0.96, 0.98, 1.02], cloud: [1, 1, 1], disc: 0 },
  // dusk on Boston Common, a year later
  dusk: { az: 235, el: 7, sun: [1.15, 0.72, 0.42], amb: [0.26, 0.26, 0.34], gnd: [0.20, 0.19, 0.22], top: "#2c3d63", mid: "#5d5a7d", hor: "#c97e4e", fog: [70, 800], sat: 1.02, lift: [0.015, 0.015, 0.035], gain: [1.03, 0.98, 0.95], card: [0.92, 0.88, 0.9], cloud: [0.9, 0.82, 0.85], disc: 0 },
};

// ---- actor helpers (project-7's exact card contract) -------------------------
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const norm = (a) => { const l = Math.hypot(...a) || 1; return a.map((v) => v / l); };
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dist = (a, b) => Math.hypot(...sub(a, b));
const camRight = (c) => norm(cross(sub(c.look, c.pos), [0, 1, 0]));
const camUp = (c) => norm(cross(camRight(c), sub(c.look, c.pos)));
/** canvas angle the key light comes FROM, for a card seen by camera c (mirror flips x) */
const lightAng = (c, L, mirror = 1) => {
  const d = [Math.cos(L.el * Math.PI / 180) * Math.cos(L.az * Math.PI / 180), Math.sin(L.el * Math.PI / 180), Math.cos(L.el * Math.PI / 180) * Math.sin(L.az * Math.PI / 180)];
  const r = camRight(c), u = camUp(c);
  const sx = (d[0] * r[0] + d[1] * r[1] + d[2] * r[2]) * mirror, sy = d[0] * u[0] + d[1] * u[1] + d[2] * u[2];
  return q(Math.atan2(-Math.max(0.25, sy), sx), 0.35);
};
const mirrorOf = (c, dir) => { const r = camRight(c); return dir[0] * r[0] + dir[1] * r[2] < 0 ? -1 : 1; };
const ext = (f, a, b) => f >= a && f < b;
const walkPhase = (d) => q(d / 1.25, 1 / 24);
const birds = (fx, f, n, x0, y, z, speed = 0.55) => {
  for (let i = 0; i < n; i++) fx.push({ id: "bird" + i, kind: "bird", pos: [x0 + f * speed + i * 5, y + i * 2 + Math.sin(f * 0.05 + i) * 1.2, z - i * 4], size: 1.5, t: q(((f * 0.09 + i * 0.33) % 1), 0.125) });
};
const puffAt = (fx, id, x, y, z, size, t, alpha = 0.45) => fx.push({ id, kind: "puff", pos: [x, y, z], size, t, alpha });
const front = (id, outfit, x, z, opts, extra = {}) => ({ id, kind: "front", outfit, pos: [x, z], pull: 0.9, opts: { light: -2.2, ...opts }, ...extra });
const side = (cam, L) => (id, outfit, x, z, dir, opts, extra = {}) => ({ id, kind: "side", wide: true, outfit, pos: [x, z], dir, pull: 0.9, opts: { light: lightAng(cam, L, mirrorOf(cam, dir)), ...opts }, ...extra });
// a column of smoke puffs rising from a funnel at (x, y, z): n layered puffs cycling upward
const smokeCol = (fx, f, x, y, z, n = 3, grow = 1.4, alpha = 0.5) => {
  for (let i = 0; i < n; i++) {
    const ph = ((f + i * 47) % 160) / 160;
    puffAt(fx, "smk" + i, x + ph * 1.6, y + ph * 5.5 * grow, z, 1.3 + ph * 3.2 * grow, q(ph, 1 / 12), alpha * (1 - ph * 0.45));
  }
};

const SHOTS = [];
const shot = (id, a, b, fn) => SHOTS.push({ id, a, b, fn });

// 01 HOOK: Richmond Street looking north — the Mont-Blanc already burning at Pier 6 (f0-602, phrases 0-6)
shot("hook", 0, 602, (f) => {
  const cam = camKeys([
    { f: 0, pos: [0, 2.6, 15], look: [0, 3.4, -15], fov: 40 },
    { f: 602, pos: [0, 2.55, 13.5], look: [0, 3.4, -15], fov: 40, ease: (t) => t },
  ], f);
  const L = LP.fireglow;
  const actors = [
    front("watcher", HALIFAX_M, -1.7, 8.2, { expr: "worried", armR: "hang", armL: "hang", blink: blinkAt(f, 3), seed: 3 }),
    front("watcherw", HALIFAX_W, 1.9, 8.8, { expr: "worried", armR: "hang", armL: "hip", blink: blinkAt(f, 6), seed: 6 }),
    front("watcherkid", SCHOOLKID, 0.2, 7.0, { expr: "shock", armR: f >= 90 ? "point" : "hang", armL: "hang", blink: blinkAt(f, 9), seed: 9 }),
  ];
  const fx = [];
  smokeCol(fx, f, 2, 3.6, -13.5, 4, 1.5, 0.55);
  fx.push({ id: "fireglow", kind: "glow", pos: [2, 2.6, -13.5], size: 5, alpha: 0.30 + 0.06 * Math.sin(f * 0.3) });
  return { cam, L, actors, fx, p: 0.02, kicks: [], dof: { focus: dist(cam.pos, [0, 2, -13]), cInf: 5 }, shadow: { c: [0, 0, -4], r: 22 }, world: { ships: [{ x: 2, z: -13.5, rot: 0.15 }, undefined, undefined] } };
});

// 02 HARBOUR: the busiest port in Canada — both ships enter the Narrows (f602-1350, phrases 7-19)
shot("harbour", 602, 1350, (f) => {
  const cam = camKeys([
    { f: 602, pos: [24, 4.2, -12], look: [-4, 1.6, -22], fov: 40 },
    { f: 1350, pos: [23, 4.0, -13], look: [-4, 1.6, -22], fov: 40, ease: (t) => t },
  ], f);
  const L = LP.morning;
  const t = easeInOut(lin(602, 1350, f));
  const mb = { x: lerp(-10, -6, t), z: lerp(-46, -26, t), rot: 0 };
  const imo = { x: lerp(7, 5, t), z: lerp(6, -16, t), rot: Math.PI };
  const fx = [];
  birds(fx, f - 602, 3, -20, 16, -30, 0.6);
  return { cam, L, actors: [], fx, p: 0.05, kicks: [], dof: { focus: dist(cam.pos, [-2, 1, -26]), cInf: 5 }, shadow: { c: [0, 0, -20], r: 30 }, world: { ships: [mb, imo, undefined] } };
});

// 03 IMO: late, fast, and on the wrong side of the channel (f1350-1796, phrases 20-28)
shot("imo", 1350, 1796, (f) => {
  const cam = camKeys([
    { f: 1350, pos: [13, 2.6, -4], look: [4, 1.8, -16], fov: 40 },
    { f: 1796, pos: [12, 2.5, -6], look: [4, 1.8, -16], fov: 40, ease: (t) => t },
  ], f);
  const L = LP.morning;
  const t = easeInOut(lin(1350, 1796, f));
  const imo = { x: lerp(5, 4.5, t), z: lerp(-16, -30, t), rot: Math.PI };
  const actors = [
    front("imocap", CAPTAIN_FR, imo.x, imo.z - 1, { expr: "stern", armR: "hang", armL: "hip", blink: blinkAt(f, 4), seed: 4 }, { lift: 1.55 }),
  ];
  const fx = [];
  birds(fx, f - 1350, 2, 0, 14, -24, 0.7);
  return { cam, L, actors, fx, p: 0.08, kicks: [], dof: { focus: dist(cam.pos, [imo.x, 1.5, imo.z]), cInf: 5 }, shadow: { c: [imo.x, 0, imo.z], r: 16 }, world: { ships: [undefined, imo, undefined] } };
});

// 04 MONTBLANC: a floating bomb, and no red flag (f1796-2696, phrases 29-43)
shot("montblanc", 1796, 2696, (f) => {
  const cam = camKeys([
    { f: 1796, pos: [-13, 2.8, 4], look: [-2, 2, -16], fov: 40 },
    { f: 2585, pos: [-11, 2.7, 2], look: [0, 2, -15], fov: 40, ease: (t) => t },
    { f: 2586, pos: [3.5, 1.7, -6], look: [0.5, 6.5, -13.5], fov: 38 },
    { f: 2696, pos: [3.4, 1.75, -5.8], look: [0.5, 6.5, -13.5], fov: 38, ease: (t) => t },
  ], f);
  const L = LP.morning;
  const t = easeInOut(lin(1796, 2500, f));
  const mb = { x: lerp(-3, 0, t), z: lerp(-28, -17, t), rot: 0 };
  const actors = [];
  if (f < 2586) {
    actors.push(
      front("mbcap", CAPTAIN_FR, mb.x - 0.6, mb.z + 1, { expr: "worried", armR: "hang", armL: "hip", blink: blinkAt(f, 5), seed: 5 }, { lift: 1.55 }),
      front("mbpilot", PILOT, mb.x + 0.8, mb.z + 1.6, { expr: "neutral", armR: "point", armL: "hang", blink: blinkAt(f, 7), seed: 7 }, { lift: 1.55 }),
    );
  } else {
    actors.push(front("piercap", CAPTAIN_FR, 0.5, -7, { expr: "worried", headTilt: -10, armR: "hang", armL: "hip", blink: blinkAt(f, 5), seed: 5 }));
  }
  return { cam, L, actors, fx: [], p: 0.10, kicks: [], dof: { focus: dist(cam.pos, [mb.x, 2, mb.z]), cInf: 5 }, shadow: { c: [mb.x, 0, mb.z], r: 18 }, world: { ships: [mb, undefined, undefined] } };
});

// 05 COLLISION: whistles, a swerve, and a gentle bump (f2696-3502, phrases 44-56)
shot("collision", 2696, 3502, (f) => {
  const cam = camKeys([
    { f: 2696, pos: [15, 3.0, -30], look: [0, 1.6, -24], fov: 40 },
    { f: 3502, pos: [13, 2.9, -28], look: [0, 1.6, -24], fov: 40, ease: (t) => t },
  ], f);
  const L = LP.morning;
  const meet = easeInOut(lin(2696, 3350, f));
  const mb = { x: lerp(0, -0.5, meet), z: lerp(-17, -23.5, meet), rot: 0 };
  let imo;
  if (f < 3380) imo = { x: lerp(4, 2.2, meet), z: lerp(-34, -24.5, meet), rot: Math.PI, tilt: f >= 3350 ? 0.04 : 0 };
  else imo = { x: 2.2, z: lerp(-24.5, -29, lin(3380, 3502, f)), rot: Math.PI, tilt: 0.03 };
  const fx = [];
  if (ext(f, 3000, 3120)) { // whistle steam from both funnels
    puffAt(fx, "wh1", mb.x, 4.6, mb.z + 1, 0.9, q(((f - 3000) % 40) / 40, 1 / 8), 0.5);
    puffAt(fx, "wh2", imo.x, 4.6, imo.z - 1, 0.9, q(((f - 3000) % 40) / 40, 1 / 8), 0.5);
  }
  return { cam, L, actors: [], fx, p: 0.14, kicks: f >= 3350 && f < 3360 ? [{ f: 3352, a: 0.12 }] : [], dof: { focus: dist(cam.pos, [0, 1.5, -24]), cInf: 5 }, shadow: { c: [0, 0, -24], r: 20 }, world: { ships: [mb, imo, undefined] } };
});

// 06 FIRE: the benzol topples, sparks fly, the ship drifts to Pier 6 (f3502-4254, phrases 57-68)
shot("fire", 3502, 4254, (f) => {
  const cam = camKeys([
    { f: 3502, pos: [-11, 2.7, 0], look: [1, 2.2, -15], fov: 40 },
    { f: 4254, pos: [-10, 2.6, -1], look: [1, 2.2, -15], fov: 40, ease: (t) => t },
  ], f);
  const L = LP.fireglow;
  const drift = easeInOut(lin(3502, 3969, f));
  const mb = { x: lerp(-0.5, 1.5, drift), z: lerp(-23.5, -14.8, drift), rot: 0.1 };
  const actors = [];
  if (f < 4100) actors.push(front("firecap", CAPTAIN_FR, mb.x - 0.6, mb.z + 1, { expr: f >= 3969 ? "worried" : "stern", armR: f >= 4050 ? "point" : "hang", armL: "hip", blink: blinkAt(f, 5), seed: 5 }, { lift: 1.55 }));
  const fx = [];
  if (ext(f, 3628, 3652)) fx.push({ id: "barrels", kind: "chips", pos: [mb.x + 0.9, 2.6, mb.z - 3], size: 1.6, t: q((f - 3628) / 24, 0.1) });
  if (f >= 3800) smokeCol(fx, f, mb.x, 3.8, mb.z, 3, 1.2, 0.5);
  for (const bs of [3969, 4060, 4150]) if (ext(f, bs, bs + 20)) fx.push({ id: "spark" + bs, kind: "burst", pos: [mb.x + 1.2, 2.2, mb.z - 4], size: 1.6, t: q((f - bs) / 20, 0.1), col: "#ffb35c" });
  if (f >= 3969) fx.push({ id: "deckfire", kind: "glow", pos: [mb.x, 2.8, mb.z - 2], size: 4, alpha: 0.32 + 0.07 * Math.sin(f * 0.35) });
  return { cam, L, actors, fx, p: 0.20, kicks: [], dof: { focus: dist(cam.pos, [mb.x, 2, mb.z]), cInf: 5 }, shadow: { c: [mb.x, 0, mb.z], r: 18 }, world: { ships: [mb, undefined, undefined] } };
});

// 07 ABANDON: the crew rows for Dartmouth; the burning ship beaches at Pier 6 (f4254-5083, phrases 69-81)
shot("abandon", 4254, 5083, (f) => {
  const atStreet = f >= 4741;
  const cam = atStreet
    ? camKeys([
        { f: 4741, pos: [0, 2.6, 17], look: [0, 2.4, -13], fov: 40 },
        { f: 5083, pos: [0, 2.55, 16], look: [0, 2.4, -13], fov: 40, ease: (t) => t },
      ], f)
    : camKeys([
        { f: 4254, pos: [14, 2.4, -6], look: [8, 0.8, -15], fov: 40 },
        { f: 4740, pos: [13.5, 2.35, -6.5], look: [8, 0.8, -15], fov: 40, ease: (t) => t },
      ], f);
  const L = LP.fireglow;
  const actors = [];
  const fx = [];
  smokeCol(fx, f, 2, 3.8, -13.5, 4, 1.5, 0.55);
  fx.push({ id: "fireglow", kind: "glow", pos: [2, 2.8, -13.5], size: 5.5, alpha: 0.32 + 0.06 * Math.sin(f * 0.3) });
  if (!atStreet) {
    actors.push(
      front("crewcap", CAPTAIN_FR, 10.2, -15.2, { expr: "worried", armR: "point", armL: "hang", blink: blinkAt(f, 5), seed: 5 }, { lift: 0.8 }),
      front("crew1", SAILOR, 9.4, -16.2, { expr: "worried", armR: "hang", armL: "hang", blink: blinkAt(f, 3), seed: 3 }, { lift: 0.8 }),
      front("crew2", SAILOR, 10.6, -16.6, { expr: "sad", armR: "hang", armL: "hip", blink: blinkAt(f, 8), seed: 8 }, { lift: 0.8 }),
    );
  } else {
    actors.push(
      front("resw", HALIFAX_W, -2.1, 10, { expr: "worried", armR: "hang", armL: "hip", blink: blinkAt(f, 6), seed: 6 }),
      front("resm", HALIFAX_M, 2.3, 11, { expr: "worried", armR: "point", armL: "hang", blink: blinkAt(f, 3), seed: 3 }),
    );
  }
  return { cam, L, actors, fx, p: 0.28, kicks: [], dof: { focus: dist(cam.pos, atStreet ? [0, 2, -13] : [8, 1, -15]), cInf: 5 }, shadow: { c: [2, 0, -12], r: 20 }, world: { ships: [{ x: 2, z: -13.5, rot: 0.15 }, undefined, undefined] } };
});

// 08 WATCHERS: the whole city comes out to watch her burn (f5083-5817, phrases 82-93)
shot("watchers", 5083, 5817, (f) => {
  const cam = camKeys([
    { f: 5083, pos: [0, 2.9, 24], look: [0, 2.3, -12], fov: 40 },
    { f: 5817, pos: [0, 2.8, 21], look: [0, 2.3, -12], fov: 40, ease: (t) => t },
  ], f);
  const L = LP.fireglow;
  const S = side(cam, L);
  const actors = [
    front("wm", HALIFAX_M, -2.6, 12, { expr: "worried", armR: "hang", armL: "hang", blink: blinkAt(f, 3), seed: 3 }),
    front("ww", HALIFAX_W, 2.8, 12.6, { expr: "worried", armR: "hang", armL: "hip", blink: blinkAt(f, 6), seed: 6 }),
    front("ww2", HALIFAX_W2, -4.8, 10.2, { expr: "neutral", armR: "hang", armL: "hang", blink: blinkAt(f, 8), seed: 8 }),
    front("wkid", SCHOOLKID, 0.4, 9.2, { expr: "shock", armR: "point", armL: "hang", blink: blinkAt(f, 9), seed: 9 }),
    front("wkid2", SCHOOLKID2, 1.7, 9.6, { expr: "shock", armR: "hang", armL: "hang", blink: blinkAt(f, 11), seed: 11 }),
  ];
  if (ext(f, 5352, 5490)) { // a schoolboy runs toward the smoke for a better look
    const d = lerp(-6, 6, lin(5352, 5490, f));
    actors.push(S("kidrun", SCHOOLKID2, d, 6, [1, 0], { mode: "walk", phase: walkPhase(Math.abs(d + 6) * 0.9), stride: 0.7, lean0: 0.08, expr: "shock", armR: "hang", armL: "hang", blink: 0, seed: 12 }));
  }
  if (f >= 5568) actors.push( // the fire crew of the Patricia hurries to the pier
    front("fireman1", FIREMAN_1917, -1.6, -3, { expr: "stern", armR: "point", armL: "hang", blink: blinkAt(f, 4), seed: 4 }),
    front("fireman2", FIREMAN_1917, 1.9, -3.6, { expr: "stern", armR: "hang", armL: "hip", blink: blinkAt(f, 7), seed: 7 }),
  );
  const fx = [];
  smokeCol(fx, f, 2, 3.8, -13.5, 4, 1.7, 0.6);
  fx.push({ id: "fireglow", kind: "glow", pos: [2, 2.8, -13.5], size: 6, alpha: 0.34 + 0.06 * Math.sin(f * 0.3) });
  return { cam, L, actors, fx, p: 0.35, kicks: [], dof: { focus: dist(cam.pos, [0, 2, -10]), cInf: 5 }, shadow: { c: [0, 0, 0], r: 24 }, world: { ships: [{ x: 2, z: -13.5, rot: 0.15 }, undefined, undefined] } };
});

// 09 COLEMAN: a sailor runs in; two men turn to run; one stops (f5817-6600, phrases 94-106)
shot("coleman", 5817, 6600, (f) => {
  const cam = camKeys([
    { f: 5817, pos: [-22, 2.1, 25], look: [-22, 1.35, 16.8], fov: 45 },
    { f: 6600, pos: [-22, 2.05, 24], look: [-22, 1.35, 16.8], fov: 45, ease: (t) => t },
  ], f);
  const L = LP.office;
  const S = side(cam, L);
  const actors = [];
  // Coleman: at his desk until the run (f6194), a few steps south, then stopped alone
  if (f < 6194) actors.push(front("coleman", COLEMAN, -22.7, 17.9, { expr: f >= 6063 ? "worried" : "neutral", armR: "hang", armL: "hip", blink: blinkAt(f, 3), seed: 3 }));
  else if (f < 6270) { const d = lerp(17.9, 20.3, lin(6194, 6270, f)); actors.push(S("coleman", COLEMAN, -22.5, d, [0, 1], { mode: "walk", phase: walkPhase((d - 17.9) * 0.9), stride: 0.7, lean0: 0.08, expr: "worried", armR: "hang", armL: "hang", blink: 0, seed: 3 })); }
  else actors.push(front("coleman", COLEMAN, -22.5, 20.3, { expr: f >= 6456 ? "stern" : "worried", headTilt: -6, armR: "hang", armL: "hang", blink: blinkAt(f, 3), seed: 3 }));
  // Lovett: beside him, then runs out and does not stop
  if (f < 6194) actors.push(front("lovett", LOVETT, -21.2, 18.1, { expr: f >= 6063 ? "worried" : "neutral", armR: "hang", armL: "hang", blink: blinkAt(f, 6), seed: 6 }));
  else if (f < 6327) { const d = lerp(18.1, 23.5, lin(6194, 6327, f)); actors.push(S("lovett", LOVETT, -21.4, d, [0, 1], { mode: "walk", phase: walkPhase((d - 18.1) * 0.9), stride: 0.75, lean0: 0.09, expr: "worried", armR: "hang", armL: "hang", blink: 0, seed: 6 })); }
  // the sailor from the Mont-Blanc runs in with the warning
  if (ext(f, 5977, 6063)) { const d = lerp(23.5, 19.6, lin(5977, 6063, f)); actors.push(S("sailor", SAILOR, -21.8, d, [0, -1], { mode: "walk", phase: walkPhase((23.5 - d) * 0.9), stride: 0.8, lean0: 0.1, expr: "worried", armR: "hang", armL: "hang", blink: 0, seed: 9 })); }
  else if (f >= 6063) actors.push(front("sailor", SAILOR, -21.8, 19.6, { expr: "worried", armR: "point", armL: "hang", blink: blinkAt(f, 9), seed: 9 }));
  return { cam, L, actors, fx: [], p: 0.45, kicks: [], dof: { focus: dist(cam.pos, [-22, 1.3, 18]), cInf: 4.5 }, shadow: { c: [-22, 0, 18], r: 10 } };
});

// 10 MESSAGE: he walks back to the key; the train stops outside the city (f6600-7472, phrases 107-123)
shot("message", 6600, 7472, (f) => {
  const atTrain = f >= 7284;
  const cam = atTrain
    ? camKeys([
        { f: 7284, pos: [-19, 2.5, 36], look: [-27.5, 2.0, 49], fov: 40 },
        { f: 7472, pos: [-19, 2.45, 36.5], look: [-27.5, 2.0, 49], fov: 40, ease: (t) => t },
      ], f)
    : camKeys([
        { f: 6600, pos: [-22, 1.95, 23.5], look: [-22, 1.25, 17.2], fov: 44 },
        { f: 7283, pos: [-22, 1.9, 23], look: [-22, 1.25, 17.2], fov: 44, ease: (t) => t },
      ], f);
  const L = atTrain ? LP.morning : LP.office;
  const S = side(cam, L);
  const actors = [];
  if (!atTrain) {
    if (f < 6652) { const d = lerp(20.3, 18.2, lin(6600, 6652, f)); actors.push(S("coleman", COLEMAN, -22.5, d, [0, -1], { mode: "walk", phase: walkPhase((20.3 - d) * 0.9), stride: 0.6, lean0: 0.06, expr: "stern", armR: "hang", armL: "hang", blink: 0, seed: 3 })); }
    else actors.push(front("coleman", COLEMAN, -22.5, 18.3, { expr: f >= 7198 ? "sad" : "stern", headTilt: f >= 7198 ? -12 : -8, armR: f >= 6750 ? "point" : "hang", armL: "hang", blink: blinkAt(f, 3), seed: 3 }));
  } else {
    actors.push(
      front("pass1", HALIFAX_M, -25.0, 47, { expr: f >= 7400 ? "soft" : "neutral", armR: "hang", armL: "hip", blink: blinkAt(f, 3), seed: 3 }),
      front("pass2", HALIFAX_W, -25.3, 53, { expr: f >= 7400 ? "soft" : "worried", armR: "hang", armL: "hang", blink: blinkAt(f, 6), seed: 6 }),
      front("pass3", HALIFAX_M2, -24.8, 59, { expr: "neutral", armR: "hang", armL: "hang", blink: blinkAt(f, 8), seed: 8 }),
    );
  }
  return { cam, L, actors, fx: [], p: 0.55, kicks: [], dof: { focus: dist(cam.pos, atTrain ? [-27.5, 1.5, 49] : [-22, 1.2, 18]), cInf: 4.5 }, shadow: { c: atTrain ? [-27.5, 0, 52] : [-22, 0, 18], r: atTrain ? 16 : 10 } };
});

// 11 EXPLOSION: 9:04 — light, a mountain of smoke, a flattened district (f7472-8502, phrases 124-135)
shot("explosion", 7472, 8502, (f) => {
  const phase = f < 8091 ? 0 : f < 8403 ? 1 : 2;
  const cam = phase === 0
    ? camKeys([
        { f: 7472, pos: [0, 3.6, 27], look: [0, 3.2, -14], fov: 40 },
        { f: 8090, pos: [0, 3.5, 25], look: [0, 3.2, -14], fov: 40, ease: (t) => t },
      ], f)
    : phase === 1
    ? camKeys([
        { f: 8091, pos: [26, 3.1, 42], look: [26, 1.4, 56], fov: 40 },
        { f: 8402, pos: [26, 3.0, 43], look: [26, 1.4, 56], fov: 40, ease: (t) => t },
      ], f)
    : camKeys([
        { f: 8403, pos: [0, 3.0, 16], look: [2, 1.2, -16], fov: 40 },
        { f: 8502, pos: [0, 3.0, 16.5], look: [2, 1.2, -16], fov: 40, ease: (t) => t },
      ], f);
  const L = LP.morning;
  const actors = [];
  const fx = [];
  let flash = 0;
  const ships = [undefined, undefined, undefined];
  if (phase === 0) {
    if (f < 7540) ships[0] = { x: 2, z: -13.5, rot: 0.15 };
    actors.push(
      front("ew1", HALIFAX_M, -3.2, 18, { expr: f >= 7600 ? "sad" : "worried", armR: "hang", armL: "hang", blink: blinkAt(f, 3), seed: 3 }),
      front("ew2", HALIFAX_W, 3.4, 18.6, { expr: f >= 7600 ? "sad" : "worried", armR: "hang", armL: "hip", blink: blinkAt(f, 6), seed: 6 }),
    );
    if (f < 7540) { smokeCol(fx, f, 2, 3.8, -13.5, 4, 1.7, 0.6); fx.push({ id: "fireglow", kind: "glow", pos: [2, 2.8, -13.5], size: 6, alpha: 0.34 }); }
    if (f >= 7540) {
      flash = clamp(1 - (f - 7540) / 50);
      for (const [bs, sz] of [[7540, 13], [7558, 10], [7580, 8]]) if (ext(f, bs, bs + 34)) fx.push({ id: "blast" + bs, kind: "burst", pos: [2, 3.5, -13.5], size: sz, t: q((f - bs) / 34, 0.08), col: "#fff3b0" });
      if (f < 7720) fx.push({ id: "blastglow", kind: "glow", pos: [2, 4, -13.5], size: 12, alpha: 0.35 * (1 - (f - 7540) / 180) });
      smokeCol(fx, f, 2, 4, -13.5, 5, 2.4, 0.62);
    }
  } else if (phase === 1) {
    actors.push(
      front("surv1", HALIFAX_M, 24, 52, { expr: "sad", armR: "chin", armL: "hang", blink: blinkAt(f, 3), seed: 3 }),
      front("surv2", HALIFAX_W2, 28.5, 53, { expr: "sad", armR: "hang", armL: "hang", blink: blinkAt(f, 6), seed: 6 }),
    );
    smokeCol(fx, f, 26, 2, 55, 2, 1.0, 0.35);
  } else {
    ships[1] = { x: 5, z: -20, rot: Math.PI };
    smokeCol(fx, f, 2, 3, -13.5, 3, 2.0, 0.4);
  }
  const kicks = phase === 0 && f >= 7540 && f < 7570 ? [{ f: 7540, a: 0.38 }, { f: 7548, a: 0.26 }, { f: 7557, a: 0.16 }] : [];
  return { cam, L, actors, fx, p: 0.62, kicks, flash, dof: { focus: dist(cam.pos, phase === 1 ? [26, 1.2, 55] : [0, 2, -13]), cInf: 5 }, shadow: { c: phase === 1 ? [26, 0, 55] : [0, 0, -6], r: 22 }, world: { ships } };
});

// 12 WAVE: the harbour throws the Imo ashore; the anchor lands miles away (f8502-9191, phrases 136-145)
shot("wave", 8502, 9191, (f) => {
  const atAnchor = f >= 8928;
  const cam = atAnchor
    ? camKeys([
        { f: 8928, pos: [32.5, 2.2, 23], look: [38, 1.3, 30], fov: 40 },
        { f: 9191, pos: [32.5, 2.15, 23.5], look: [38, 1.3, 30], fov: 40, ease: (t) => t },
      ], f)
    : camKeys([
        { f: 8502, pos: [18, 3.2, 10], look: [26, 1.5, -6], fov: 40 },
        { f: 8927, pos: [17.5, 3.1, 9.5], look: [26, 1.5, -6], fov: 40, ease: (t) => t },
      ], f);
  const L = LP.morning;
  const S = side(cam, L);
  const actors = [];
  const ships = [undefined, undefined, undefined];
  if (!atAnchor) {
    if (f < 8780) ships[2] = { x: lerp(-4, 20, easeIn(lin(8502, 8780, f))), z: lerp(-13, -5, lin(8502, 8780, f)), rot: Math.PI / 2 };
    else if (f < 8860) ships[2] = { x: 22, z: -4.5, rot: Math.PI / 2 };
    if (f < 8689) ships[1] = { x: 5, z: -20, rot: Math.PI };
    else { const t = easeOut(lin(8689, 8827, f)); ships[1] = { x: lerp(5, 16, t), z: lerp(-20, -52, t), rot: Math.PI + 0.2 * t, tilt: 0.14 * t }; }
    if (f < 8600) actors.push(
      front("covew", HALIFAX_W, 27, 0, { expr: "worried", armR: "hang", armL: "hip", blink: blinkAt(f, 6), seed: 6 }),
      front("covekid", SCHOOLKID2, 28.5, 1, { expr: "worried", armR: "hang", armL: "hang", blink: blinkAt(f, 9), seed: 9 }),
    );
    else if (f < 8780) { const d = lerp(27, 33, lin(8600, 8780, f)); actors.push(S("covew", HALIFAX_W, d, 1, [1, 0], { mode: "walk", phase: walkPhase((d - 27) * 0.9), stride: 0.8, lean0: 0.09, expr: "worried", armR: "hang", armL: "hang", blink: 0, seed: 6 })); }
  } else {
    actors.push(front("farmer", HALIFAX_M, 35.5, 26.5, { expr: "worried", armR: "chin", armL: "hang", blink: blinkAt(f, 3), seed: 3 }));
  }
  return { cam, L, actors, fx: [], p: 0.72, kicks: [], dof: { focus: dist(cam.pos, atAnchor ? [38, 1, 30] : [22, 1.5, -4]), cInf: 5 }, shadow: { c: atAnchor ? [38, 0, 30] : [22, 0, -2], r: 16 }, world: { ships } };
});

// 13 AFTERMATH: the blinded, the fires, the one fireman, the count (f9191-10002, phrases 146-157)
shot("aftermath", 9191, 10002, (f) => {
  const cam = camKeys([
    { f: 9191, pos: [19, 2.9, 43], look: [28, 1.4, 57], fov: 40 },
    { f: 10002, pos: [19.5, 2.8, 44], look: [28, 1.4, 57], fov: 40, ease: (t) => t },
  ], f);
  const L = LP.morning;
  const actors = [];
  if (f < 9372) actors.push(front("blinded", HALIFAX_W, 24, 50, { expr: "sad", armR: "chin", armL: "hang", headTilt: -8, blink: blinkAt(f, 6), seed: 6 }));
  else if (f < 9522) actors.push(front("searcher", HALIFAX_M, 27, 52, { expr: "worried", armR: "hang", armL: "hang", blink: blinkAt(f, 3), seed: 3 }));
  else if (f < 9665) actors.push(front("fireman", FIREMAN_1917, 26, 54, { expr: "sad", armR: "hang", armL: "hang", headTilt: -6, blink: blinkAt(f, 4), seed: 4 }));
  else actors.push(
    front("grp1", HALIFAX_M, 24, 51, { expr: "sad", armR: "hang", armL: "hip", blink: blinkAt(f, 3), seed: 3 }),
    front("grp2", HALIFAX_W, 26.5, 51.5, { expr: "sad", armR: "hang", armL: "hang", blink: blinkAt(f, 6), seed: 6 }),
    front("grp3", SCHOOLKID, 25.2, 49.6, { expr: "sad", armR: "hang", armL: "hang", blink: blinkAt(f, 9), seed: 9 }),
  );
  const fx = [];
  smokeCol(fx, f, 26, 2.2, 55, 2, 1.1, 0.35);
  if (ext(f, 9372, 9522)) { fx.push({ id: "ruinfire1", kind: "glow", pos: [29, 1.2, 58], size: 2.6, alpha: 0.4 }); fx.push({ id: "ruinfire2", kind: "glow", pos: [22.5, 1.0, 53], size: 2.0, alpha: 0.35 }); }
  return { cam, L, actors, fx, p: 0.78, kicks: [], dof: { focus: dist(cam.pos, [26, 1.2, 54]), cInf: 5 }, shadow: { c: [26, 0, 55], r: 16 } };
});

// 14 BLIZZARD: snow buries the ruins; the relief trains fight through (f10002-10446, phrases 158-167)
shot("blizzard", 10002, 10446, (f) => {
  const atTrain = f >= 10112;
  const cam = atTrain
    ? camKeys([
        { f: 10112, pos: [-19, 2.6, 32], look: [-27.5, 1.8, 50], fov: 40 },
        { f: 10446, pos: [-19, 2.55, 32.5], look: [-27.5, 1.8, 50], fov: 40, ease: (t) => t },
      ], f)
    : camKeys([
        { f: 10002, pos: [20, 2.9, 44], look: [27, 1.3, 56], fov: 40 },
        { f: 10111, pos: [20, 2.9, 44.5], look: [27, 1.3, 56], fov: 40, ease: (t) => t },
      ], f);
  const L = LP.snow;
  const actors = [];
  if (!atTrain) actors.push(
    front("huddle1", HALIFAX_M, 25, 52, { expr: "sad", headTilt: -8, armR: "hang", armL: "hang", blink: blinkAt(f, 3), seed: 3 }),
    front("huddle2", HALIFAX_W, 27, 52.5, { expr: "sad", headTilt: -8, armR: "hang", armL: "hip", blink: blinkAt(f, 6), seed: 6 }),
  );
  else actors.push(
    front("soldier", SOLDIER_1917, -25.1, 48, { expr: "neutral", armR: "point", armL: "hang", blink: blinkAt(f, 4), seed: 4 }),
    front("nurse", NURSE, -25.4, 54, { expr: "soft", armR: "hang", armL: "hang", blink: blinkAt(f, 6), seed: 6 }),
    front("helper", HALIFAX_M, -24.9, 60, { expr: "neutral", armR: "hang", armL: "hip", blink: blinkAt(f, 3), seed: 3 }),
  );
  return { cam, L, actors, fx: [], p: 0.85, kicks: [], dof: { focus: dist(cam.pos, atTrain ? [-27.5, 1.5, 50] : [26, 1.2, 54]), cInf: 5 }, shadow: { c: atTrain ? [-27.5, 0, 52] : [26, 0, 55], r: 15 } };
});

// 15 LEGACY: the inquiry, the rebuild, the tree, and a name in stone (f10446-11565, phrases 168-187)
shot("legacy", 10446, 11565, (f) => {
  const phase = f < 10655 ? 0 : f < 10865 ? 1 : f < 11290 ? 2 : 3;
  const cam = phase === 0
    ? camKeys([
        { f: 10446, pos: [-22, 2.1, 25.5], look: [-22, 1.4, 16.5], fov: 44 },
        { f: 10654, pos: [-22, 2.05, 25], look: [-22, 1.4, 16.5], fov: 44, ease: (t) => t },
      ], f)
    : phase === 1
    ? camKeys([
        { f: 10655, pos: [0, 2.8, 20], look: [0, 2.2, -10], fov: 40 },
        { f: 10864, pos: [0, 2.75, 19], look: [0, 2.2, -10], fov: 40, ease: (t) => t },
      ], f)
    : phase === 2
    ? camKeys([
        { f: 10865, pos: [-40, 2.7, 41], look: [-40, 3.6, 55], fov: 40 },
        { f: 11289, pos: [-40, 2.6, 42], look: [-40, 3.6, 55], fov: 40, ease: (t) => t },
      ], f)
    : camKeys([
        { f: 11290, pos: [-16, 2.1, 12.5], look: [-16, 1.0, 6], fov: 40 },
        { f: 11565, pos: [-16, 2.0, 12], look: [-16, 1.0, 6], fov: 40, ease: (t) => t },
      ], f);
  const L = phase === 0 ? LP.office : phase === 2 ? LP.dusk : LP.morning;
  const actors = [];
  const fx = [];
  const ships = [undefined, undefined, undefined];
  if (phase === 0) {
    actors.push(
      front("official", OFFICIAL_1917, -23.4, 18, { expr: "stern", armR: "hang", armL: "hip", blink: blinkAt(f, 4), seed: 4 }),
      front("inqcap", CAPTAIN_FR, -22, 18.4, { expr: "neutral", armR: "hang", armL: "hang", blink: blinkAt(f, 5), seed: 5 }),
      front("inqpilot", PILOT, -20.6, 18, { expr: "neutral", armR: "hang", armL: "hang", blink: blinkAt(f, 7), seed: 7 }),
    );
  } else if (phase === 1) {
    actors.push(
      front("worker1", HALIFAX_M, -3, 8, { expr: "neutral", armR: "hang", armL: "hip", blink: blinkAt(f, 3), seed: 3 }),
      front("worker2", HALIFAX_M2, 3.5, 10, { expr: "neutral", armR: "hang", armL: "hang", blink: blinkAt(f, 8), seed: 8 }),
    );
    if (ext(f, 10680, 10840)) fx.push({ id: "hammer", kind: "hammer", pos: [-2.1, 1.7, 8], size: 1 });
    if (f >= 10700) ships[1] = { x: lerp(-30, 30, lin(10700, 10864, f)), z: -30, rot: Math.PI / 2 };
  } else if (phase === 2) {
    actors.push(
      front("treew", HALIFAX_W, -42, 49, { expr: "soft", armR: "hang", armL: "hip", blink: blinkAt(f, 6), seed: 6 }),
      front("treem", HALIFAX_M, -38, 49.5, { expr: "soft", armR: "hang", armL: "hang", blink: blinkAt(f, 3), seed: 3 }),
      front("treew2", HALIFAX_W2, -40.5, 47.3, { expr: "soft", armR: "hang", armL: "hang", blink: blinkAt(f, 8), seed: 8 }),
    );
    for (const [lx, lz] of [[-45, 50], [-35, 50], [-45, 60], [-35, 60]]) fx.push({ id: "lamp" + lx + lz, kind: "glow", pos: [lx, 3.35, lz], size: 1.6, alpha: 0.3 });
    if (f >= 11055) fx.push({ id: "treeglow", kind: "glow", pos: [-40, 5.5, 55], size: 7, alpha: 0.38 + 0.05 * Math.sin(f * 0.2) });
  } else {
    actors.push(front("visitor", HALIFAX_M, -14.6, 7.5, { expr: "sad", headTilt: f >= 11462 ? -10 : 0, armR: "hang", armL: "hang", blink: blinkAt(f, 3), seed: 3 }));
  }
  return { cam, L, actors, fx, p: phase === 3 ? 1 : 0.92, kicks: [], dof: { focus: dist(cam.pos, phase === 2 ? [-40, 3, 52] : phase === 3 ? [-16, 1, 6.5] : [0, 1.5, 12]), cInf: 5 }, shadow: { c: phase === 2 ? [-40, 0, 52] : phase === 3 ? [-16, 0, 6] : phase === 0 ? [-22, 0, 18] : [0, 0, 8], r: 14 }, world: { ships } };
});

export const SHOTLIST = SHOTS.map((s) => ({ id: s.id, a: s.a, b: s.b }));
export const shotAt = (f) => SHOTS.find((s) => f >= s.a && f < s.b) || SHOTS[SHOTS.length - 1];

export const frameState = (f) => {
  const s = shotAt(f), r = s.fn(f);
  const cam = { ...r.cam, pos: [...r.cam.pos], look: [...r.cam.look] };
  // creeping push on every frame (no static holds) and impact kicks
  const [kx, ky] = kick(f, r.kicks || []);
  if (kx || ky) {
    const d = dist(cam.pos, cam.look), R = camRight(cam), U = camUp(cam);
    cam.look = add3(cam.look, [R[0] * kx * d + U[0] * ky * d, R[1] * kx * d + U[1] * ky * d, R[2] * kx * d + U[2] * ky * d]);
  }
  const world = { progress: r.p ?? 0, slab: null, plug: null, short: false, routeLong: null, routeShort: null, ships: [], ...(r.world || {}) };
  return { shot: s.id, cam, light: r.L, actors: r.actors || [], fx: r.fx || [], world, flash: r.flash || 0, vign: r.vign ?? 0.18, dof: r.dof, shadow: r.shadow };
};
