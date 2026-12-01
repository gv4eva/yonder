# Orbs

Each folder is an orb of the Marketplace (#114): an `orb.json` of values for the orb of the talk button
(`src/Orb.tsx`). An orb is data, not a page, so it cannot run code. The keys:

- `rings`: 1 or 2. The ink ring only, or the ink ring and the color ring.
- `glow`: 0 to 3. The number of blurred layers under the rings.
- `dots`: true or false. The small dots of light that leave the orb.
- `waves`: 1 to 4 waves, each `[count 1–8, size 0–6, speed −3–3]`. The shape of the rings.

The colors come from the theme and the Accent setting, not from the orb.
