// The signature of an update for Linux and Windows. `tauri signer sign` makes it, with the key that also signs the
// update of the Mac app, and its public key is in src-tauri/tauri.conf.json. So the bridge installs only an archive of
// the release key, also when the download server gives another file. Check: `bun bridge/signed.ts`.
import { createHash, createPublicKey, generateKeyPairSync, sign, verify } from "node:crypto";
import conf from "../src-tauri/tauri.conf.json";

// The second line of a minisign text, which Tauri keeps as base64: 2 bytes of the kind, 8 bytes of the key ID, the rest.
const part = (text: string) => Buffer.from(Buffer.from(text, "base64").toString().split("\n")[1] ?? "", "base64");

// True when `sig`, the text of a .sig file, signs `file` with `pubkey`.
export function signed(file: Uint8Array, sig: string, pubkey: string = conf.plugins.updater.pubkey) {
  try {
    const pub = part(pubkey);
    const s = part(sig);
    // "ED" is a signature of the BLAKE2b-512 hash of the file, the only kind that Tauri makes.
    if (pub.length !== 42 || s.length !== 74 || s.toString("latin1", 0, 2) !== "ED" || !s.subarray(2, 10).equals(pub.subarray(2, 10))) return false;
    const key = createPublicKey({ key: Buffer.concat([Buffer.from("302a300506032b6570032100", "hex"), pub.subarray(10)]), format: "der", type: "spki" });
    return verify(null, createHash("blake2b512").update(file).digest(), key, s.subarray(10));
  } catch {
    return false;
  }
}

if (import.meta.main) {
  const assert = (ok: unknown, what: string) => {
    if (!ok) throw new Error(`FAIL: ${what}`);
    console.log(`ok: ${what}`);
  };
  // A file and its .sig from a release, for a check with the real key: `bun bridge/signed.ts <file> <file.sig>`.
  const [file, sigFile] = process.argv.slice(2);
  if (file) {
    assert(signed(new Uint8Array(await Bun.file(file).arrayBuffer()), await Bun.file(sigFile).text()), `the release key signed ${file}`);
    process.exit(0);
  }
  const text = (kind: string, id: Buffer, bytes: Buffer) => Buffer.from(`untrusted comment: test\n${Buffer.concat([Buffer.from(kind), id, bytes]).toString("base64")}\n`).toString("base64");
  const pair = () => {
    const { publicKey, privateKey } = generateKeyPairSync("ed25519");
    const id = Buffer.from(crypto.getRandomValues(new Uint8Array(8)));
    const pub = text("Ed", id, publicKey.export({ format: "der", type: "spki" }).subarray(12));
    return { pub, sign: (data: Uint8Array) => text("ED", id, sign(null, createHash("blake2b512").update(data).digest(), privateKey)) };
  };
  const [a, b] = [pair(), pair()];
  const data = new TextEncoder().encode("the archive of an update");
  const sig = a.sign(data);
  assert(signed(data, sig, a.pub), "a signature of the key passes");
  assert(!signed(new TextEncoder().encode("the archive of an update."), sig, a.pub), "a changed file fails");
  assert(!signed(data, b.sign(data), a.pub), "a signature of another key fails");
  assert(!signed(data, "", a.pub) && !signed(data, "not a signature", a.pub) && !signed(data, sig, ""), "an empty or broken signature fails");
  assert(part(conf.plugins.updater.pubkey).length === 42, "tauri.conf.json holds a public key");
}
