// Push notifications to the paired phones. See "Push" in docs/wiki/phone.md.
// The bridge seals the title and the text with the push key of the phone (AES-GCM). Only the phone has that key, so the
// relay and Apple carry a blob that they cannot read. The notification service extension of the phone opens it.
// The push goes through the relay (POST /push), which holds the APNs key of Yonder. A computer with an own key, for an
// own build of the phone app, sends straight to Apple: APNS_TEAM_ID, APNS_KEY_ID and APNS_TOPIC in .env, and
// AuthKey_<APNS_KEY_ID>.p8 from the Apple Developer site, both in ~/.config/yonder.
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { apns, sealedPush, type Apns } from "../relay/main";

// The title and the text, sealed with the 32-byte key of the phone: base64 of the IV (12 bytes), then the ciphertext
// with its tag. This is the "combined" form of AES.GCM.SealedBox in CryptoKit. `sound` is the name of a file in
// Library/Sounds of the phone (phoneSound in src/sounds.ts). The extension of the phone plays it, and with no `sound` the
// push keeps the default sound of the phone. An extension from before it ignores the key.
export async function seal(key: string, title: string, body: string, sound?: string) {
  const k = await crypto.subtle.importKey("raw", Buffer.from(key, "base64"), "AES-GCM", false, ["encrypt"]);
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const box = await crypto.subtle.encrypt({ name: "AES-GCM", iv }, k, new TextEncoder().encode(JSON.stringify({ title, body, ...(sound && { sound }) })));
  return Buffer.concat([iv, new Uint8Array(box)]).toString("base64");
}

export function pusher(dir: string, team: string, relay: string, token: () => string) {
  const env = existsSync(join(dir, ".env")) ? readFileSync(join(dir, ".env"), "utf8") : "";
  const line = (name: string) => env.match(new RegExp(`^${name}=(.+)$`, "m"))?.[1].trim();
  const keyId = line("APNS_KEY_ID");
  const file = keyId && join(dir, `AuthKey_${keyId}.p8`);
  const own: Apns | undefined = team && file && existsSync(file) ? apns(readFileSync(file, "utf8"), keyId!, team, line("APNS_TOPIC")) : undefined;
  const url = `${relay.replace(/^ws/, "http")}/push`;
  let told = false;

  // Returns true when Apple took the push, false when the device token is dead, so that the caller forgets it, and
  // undefined when nothing went.
  return async (device: string, key: string | undefined, title: string, body: string, sound?: string) => {
    let sent: { status: number; reason: string };
    if (own) {
      // An app from before the push key gets the text as it is: the key of this computer is its own.
      sent = await own(device, key ? sealedPush(await seal(key, title, body, sound)) : JSON.stringify({ aps: { alert: { title, body }, sound: "default" } }));
    } else if (!key) {
      if (!told) (told = true), console.error("Yonder push: a phone has no push key. Update the Yonder app on it.");
      return undefined;
    } else {
      const res = await fetch(url, {
        method: "POST",
        headers: { "content-type": "application/json", "x-yonder-token": token() },
        body: JSON.stringify({ device, sealed: await seal(key, title, body, sound) }),
        signal: AbortSignal.timeout(15_000),
      });
      sent = res.headers.get("content-type")?.includes("json") ? await res.json() : { status: res.status, reason: await res.text() };
    }
    if (sent.status === 200) return true;
    console.error(`Yonder push: ${sent.status} ${sent.reason}`);
    return sent.status === 410 || sent.reason === "BadDeviceToken" ? false : undefined;
  };
}
