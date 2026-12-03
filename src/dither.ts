// The picture of a maker with no logo: a small dithered orb in the color of the text, so it fits both looks, as the
// logos do. The name picks one of six forms and the side of its light, so each maker keeps its own picture and no file
// is stored. The same code is in src/site/dither.js of yonder.so; change both.
export const DITHER_SIZE = 24;
const N = DITHER_SIZE;
// The 4×4 Bayer matrix of an ordered dither: a cell is on when its light is above its threshold.
const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];
const hash = (text: string) => [...text].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7);

// The light of each form at the point (u, v) of -1 to 1, with the light from the side (lx, ly).
type Form = (u: number, v: number, r: number, lx: number, ly: number) => number;
const FORMS: Form[] = [
  // A sphere with the light on one side.
  (u, v, r, lx, ly) => {
    if (r > 0.92) return 0;
    const nx = u / 0.92, ny = v / 0.92, nz = Math.sqrt(Math.max(0, 1 - nx * nx - ny * ny));
    return Math.max(0.06, (nx * lx + ny * ly) * 0.75 + nz * 0.65);
  },
  // A ring, as the orb of Yonder, brighter on one side.
  (u, v, r, lx, ly) => Math.exp(-(((r - 0.6) / 0.2) ** 2)) * (0.8 + 0.35 * ((u * lx + v * ly) / Math.max(r, 0.01))),
  // Ripples that fade to the edge.
  (u, v, r, lx, ly) => (r > 0.95 ? 0 : (0.5 + 0.5 * Math.cos(r * 15 - (lx + ly) * 2)) * (1.15 - r)),
  // A crescent.
  (u, v, r, lx, ly) => (r > 0.9 ? 0 : Math.hypot(u + 0.42 * lx, v + 0.42 * ly) > 0.82 ? 0.95 : 0.1),
  // A disc in a soft gradient.
  (u, v, r, lx, ly) => (r > 0.92 ? 0 : 0.5 + 0.5 * (u * lx + v * ly)),
  // A glow that fades from its center.
  (u, v, r) => Math.max(0, 1 - r * 1.05) ** 1.4,
];

// The SVG path of the lit cells, with one rectangle for each run of cells in a row.
export function ditherPath(seed: string) {
  const h = hash(seed);
  const form = FORMS[h % FORMS.length];
  const a = ((h >> 4) % 8) * (Math.PI / 4);
  const lx = Math.cos(a), ly = Math.sin(a);
  let d = "";
  for (let y = 0; y < N; y++) {
    let run = -1;
    for (let x = 0; x <= N; x++) {
      const u = ((x + 0.5) / N) * 2 - 1, v = ((y + 0.5) / N) * 2 - 1;
      const on = x < N && form(u, v, Math.hypot(u, v), lx, ly) * 16 > BAYER[(y % 4) * 4 + (x % 4)] + 0.5;
      if (on && run < 0) run = x;
      if (!on && run >= 0) (d += `M${run} ${y}h${x - run}v1h${run - x}z`), (run = -1);
    }
  }
  return d;
}
