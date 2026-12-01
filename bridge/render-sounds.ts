// Renders the two notes of a call (the tone that `chime` in src/voice.ts made before the pack) to two wav files of the
// built-in sound pack, so that the pack is files only and the notch, the push and the Marketplace need no second
// format. Run: bun bridge/render-sounds.ts
// whoosh.wav is the old public/whoosh.m4a as 16-bit wav (afconvert -f WAVE -d LEI16@44100). drip.wav is the drip of the app
// before the pack.
const RATE = 44100;

// The same curve as the old `chime`: two notes of 0.09 s, the level holds 0.18 s, then it falls to 0.0001 at 0.4 s.
function chime(up: boolean) {
  const n = Math.round(RATE * 0.4);
  const out = new Int16Array(n);
  let phase = 0;
  for (let i = 0; i < n; i++) {
    const t = i / RATE;
    const f = t < 0.09 === up ? 660 : 880;
    const gain = t < 0.18 ? 0.2 : 0.2 * Math.pow(0.0001 / 0.2, (t - 0.18) / 0.22);
    phase += (2 * Math.PI * f) / RATE;
    out[i] = Math.round(Math.sin(phase) * gain * 32767);
  }
  return out;
}

function wav(samples: Int16Array) {
  const head = Buffer.alloc(44);
  head.write("RIFF", 0);
  head.writeUInt32LE(36 + samples.byteLength, 4);
  head.write("WAVEfmt ", 8);
  head.writeUInt32LE(16, 16);
  head.writeUInt16LE(1, 20); // PCM
  head.writeUInt16LE(1, 22); // mono
  head.writeUInt32LE(RATE, 24);
  head.writeUInt32LE(RATE * 2, 28);
  head.writeUInt16LE(2, 32);
  head.writeUInt16LE(16, 34);
  head.write("data", 36);
  head.writeUInt32LE(samples.byteLength, 40);
  return Buffer.concat([head, Buffer.from(samples.buffer)]);
}

const dir = new URL("../public/sounds/yonder/", import.meta.url);
await Bun.write(new URL("chime-up.wav", dir), wav(chime(true)));
await Bun.write(new URL("chime-down.wav", dir), wav(chime(false)));
