// Halifax 1917 geography, shared by the world builder (main.js) and the staging (story.js).
// Flat plain (y = 0) in every direction. The harbour water lies north (z < -12);
// Pier 6 juts into it at x ~ 0; Richmond Street runs south from the pier (z 0..34);
// the railway yard and dispatch office are west (-22, 18) with the stopped train
// far down the same rails (-22, 46..67); the ruins set is south-east (26, 55);
// Tufts Cove is on the east shore (30, -4); the anchor field is east (38, 30);
// Boston Common is far west (-40, 55); Dartmouth silhouettes sit across the water (z -70).
export const sstep = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

export const LAND_Y = 0, SEA_Y = 0;

/** normalised distance from the field centre (kept for engine compatibility) */
export const islandR = (x, z) => Math.hypot(x / 104, z / 88);

export const groundAt = (x, z, p = 0) => {
  void x; void z; void p;
  return LAND_Y;
};

// ---- world state derived from story progress p (0 = the morning of 6 Dec, 1 = the tree is lit) ----
export const shipsIn = (p) => sstep(0.55, 0.8, p);
