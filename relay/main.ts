// The Yonder relay. It joins the bridge of Yonder on a computer and the Yonder app on a phone, and forwards their frames.
// The phone and the bridge encrypt the frames end to end, so the relay cannot read or change them.
// Yonder runs this relay at wss://relay.yonder.so. README.md tells how to run your own.
//   /host          the bridge of a computer, with its secret token in the header x-yonder-token (or ?token=T, from
//                  an older bridge). Its room is a hash of the token.
//   /phone?room=R  a phone. The relay gives each phone a number, so that more phones can use one computer.
//   /privacy       the privacy policy of the phone app, for Google Play.
//   /push          a push from a bridge to one of its phones, with the token of the bridge in x-yonder-token. The bridge
//                  encrypts the push to the phone, so the relay forwards a sealed blob to Apple (APNs). See pushOf.
//   /<id>/...      the Claude connector of a computer, such as https://tunnel.yonder.so/<id>/mcp, and the OAuth
//                  discovery paths with the id inside, such as /.well-known/oauth-protected-resource/<id>/mcp. The relay
//                  ends HTTPS for these requests, so it can read them. They are not end to end encrypted.
// To the bridge, a binary frame starts with the number of the phone (4 bytes). Text frames are control
// messages: {"open":n} and {"close":n} from the relay, {"close":n,"reason":"..."} and "ping" from the bridge, and
// {"next":bytes} from both before a large frame (see allow).
// A request of the connector is one text frame {"http":n,"method","path","origin","headers","body"}, and the bridge
// answers with one text frame {"http":n,"status","headers","body"}. The bodies are text: the connector sends JSON,
// forms and HTML only.
import type { ServerWebSocket } from "bun";
import { connect, type SecureClientSessionOptions } from "node:http2";

// seen: the time of the last frame of a bridge, or later while a large frame of it is on its way. device: the end of
// the public key of a phone, for the statistics.
// country: the country of the socket, from the header of Cloudflare. The relay never sends the IP address, the city or
// the position.
type Peer = { room: string; id: number; host: boolean; seen: number; connector?: string; device?: string; app?: string; country?: string };

// The bridge pings every 3 seconds. A Mac that sleeps sends nothing, but its socket can stay open for minutes.
// So a bridge with no frame for 15 seconds is offline, and the phones show it.
const SILENT = 15_000;

// A frame arrives only when it is complete, and the pings and the pongs wait behind it. On a slow link a frame of 1 MB
// takes a minute or more. So each side sends {"next":bytes} before a frame of LARGE bytes or more, and the other side
// waits that long before it counts the silence: at 8 KB a second, about half of the slowest link we measured.
// `allow` gives the new end of the wait, 2 minutes ahead at most, the time that a request of the phone lives. So a
// socket that dies under a large frame still closes. bridge/relay.ts uses these too.
export const LARGE = 16_384;
export const allow = (until: number, bytes: number) => Math.min(Math.max(until, Date.now()) + bytes / 8, Date.now() + 120_000);

// A phone that knows the room cannot act as the Mac, because only the Mac knows the token. bridge/relay.ts imports this
// function for the QR code. Docker builds the relay from this folder only, so the relay imports nothing of the bridge.
export async function roomOf(token: string) {
  const hash = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(token)));
  return btoa(String.fromCharCode(...hash.subarray(0, 16))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

// The id of the Claude connector of a computer, in its address. It is also a hash of the token, so only the bridge with
// the token can take it, but not the room, so a phone that knows the room does not know the address.
export const connectorOf = (token: string) => roomOf(`connector:${token}`);
const CONNECTOR = /^\/(?:([\w-]{22})(?:\/.*)?|\.well-known\/[\w-]+\/([\w-]{22})(?:\/.*)?)$/;
const CONNECTOR_TIME = 60_000;
// A request of a connector is a few KB of JSON. The relay keeps each body in memory, so a larger one gets 413.
const CONNECTOR_BODY = 1 << 20;
// The headers of Cloudflare and of the proxy stay on the relay. The bridge sees the request as the client sent it.
const LOCAL = /^(host|connection|content-length|transfer-encoding|keep-alive|upgrade|cdn-loop|true-client-ip|x-real-ip|x-forwarded-|cf-)/;
// Anyone can connect a bridge, and the answers of its connector come from the domain of the relay, such as yonder.so.
// So an answer sets and clears no cookie, and runs no script. It gets the policy of the page of the code (form in
// bridge/remote.ts of Yonder).
const UNSAFE = /^(set-cookie|clear-site-data|content-security-policy)$/i;
const CSP = "default-src 'none'; style-src 'unsafe-inline'; frame-ancestors 'none'";
const text = (status: number, body: string) => new Response(body, { status, headers: { "content-type": "text/plain; charset=utf-8", "cache-control": "no-store" } });

// STATS_URL and STATS_TOKEN send the open and the close of each socket to a statistics server, for Yonder the
// site yonder.so (POST /api/relay/events). Without STATS_URL, the relay sends nothing. A failure never stops the relay.
// The events go one at a time, in order. When the site does not answer or answers 5xx, as during a deploy of about
// 15 seconds, the relay tries the event again after 1, 2, 4, 8 and 16 seconds. Before, a close lost in a deploy left
// a phone online on the backstage until the Mac connected again.
type Event = { event: "open" | "close" | "refused"; role: "host" | "phone"; key?: number; device?: string; app?: string; country?: string; code?: number; reason?: string };
let sending = Promise.resolve();
function stat(mac: string, e: Event) {
  if (!process.env.STATS_URL) return;
  const headers = { "content-type": "application/json", authorization: `Bearer ${process.env.STATS_TOKEN ?? ""}` };
  const body = JSON.stringify({ ...e, mac, at: Date.now() });
  // ponytail: one queue for all rooms, so a long outage of the site delays each event; drop old events if that matters.
  sending = sending.then(async () => {
    for (let wait = 1000; ; wait *= 2) {
      const sent = await fetch(process.env.STATS_URL!, { method: "POST", headers, body, signal: AbortSignal.timeout(5000) }).then((r) => r.status < 500, () => false);
      if (sent || wait > 16000) return;
      await Bun.sleep(wait);
    }
  });
}

// The push that Apple carries: a fixed text, and `e`, the title and the text that the bridge sealed with the push key of
// the phone (bridge/push.ts). The notification service extension of the phone (ios/gen/apple/YonderNotify) opens `e`
// and shows the real text. An app with no such extension shows the fixed text.
export const sealedPush = (e: string) => JSON.stringify({ aps: { alert: { title: "Yonder", body: "Open Yonder to read it." }, "mutable-content": 1, sound: "default" }, e });

// Sends pushes to Apple with a key of the Apple Developer site: `key` is the base64 of the .p8 file, with or without
// its PEM lines. The relay and the bridge with an own key (bridge/push.ts) use it. The fetch of Bun has no HTTP/2, and
// APNs needs it, so this uses node:http2. It logs nothing: the caller gets the status and the reason of Apple.
export type Apns = (device: string, payload: string) => Promise<{ status: number; reason: string }>;
export function apns(key: string, keyId: string, team: string, topic = "com.vladartym.yonder"): Apns {
  const hosts = ["https://api.push.apple.com", "https://api.sandbox.push.apple.com"];
  const b64url = (b: ArrayBuffer | string) => Buffer.from(typeof b === "string" ? b : new Uint8Array(b)).toString("base64url");
  let jwt = { token: "", at: 0 };
  // Apple takes a new token at most every 20 minutes and refuses one older than 1 hour.
  async function token() {
    if (Date.now() - jwt.at < 30 * 60_000) return jwt.token;
    const der = Buffer.from(key.replace(/-----[^-]+-----|\s/g, ""), "base64");
    const signer = await crypto.subtle.importKey("pkcs8", der, { name: "ECDSA", namedCurve: "P-256" }, false, ["sign"]);
    const body = `${b64url(JSON.stringify({ alg: "ES256", kid: keyId }))}.${b64url(JSON.stringify({ iss: team, iat: Math.floor(Date.now() / 1000) }))}`;
    // WebCrypto gives the raw r||s signature, which is the form that ES256 needs.
    const sig = await crypto.subtle.sign({ name: "ECDSA", hash: "SHA-256" }, signer, new TextEncoder().encode(body));
    jwt = { token: `${body}.${b64url(sig)}`, at: Date.now() };
    return jwt.token;
  }
  function post(host: string, device: string, auth: string, payload: string) {
    return new Promise<{ status: number; reason: string }>((resolve, reject) => {
      // Bun 1.3 loses the h2 of ALPN on a connect to both IPv4 and IPv6, about 1 time in 3, with the error "h2 is not
      // supported". One family has no such error. The types miss family, which goes to net.connect.
      const client = connect(host, { family: 4 } as SecureClientSessionOptions);
      client.on("error", reject);
      const req = client.request({ ":method": "POST", ":path": `/3/device/${device}`, authorization: `bearer ${auth}`, "apns-topic": topic, "apns-push-type": "alert" });
      let status = 0;
      let data = "";
      req.setTimeout(10_000, () => (client.destroy(), reject(new Error("APNs did not answer"))));
      req.on("response", (h) => (status = Number(h[":status"])));
      req.on("data", (d) => (data += d));
      req.on("end", () => {
        client.close();
        let reason = "";
        try { reason = status === 200 ? "" : (JSON.parse(data || "{}").reason ?? data); } catch { reason = data; }
        resolve({ status, reason });
      });
      req.on("error", reject);
      req.end(payload);
    });
  }
  // A debug build of the app has a token of the sandbox, and a TestFlight build has a token of production, so a
  // "BadDeviceToken" from production tries the sandbox.
  return async (device, payload) => {
    const auth = await token();
    let last = { status: 0, reason: "" };
    for (const host of hosts) {
      last = await post(host, device, auth, payload);
      if (last.status === 200 || last.reason !== "BadDeviceToken") break;
    }
    return last;
  };
}

// The pushes of each pairing (a room and a phone) in the current window. A bridge sends a push when an agent finishes,
// waits or reminds, so 60 in 10 minutes is far more than a real computer sends, and it stops a bridge that loops. Anyone
// can make a token, so each phone also has a limit of its own, for all its computers together.
const PUSH_LIMIT = 60;
const PUSH_PHONE_LIMIT = 180;
const PUSH_WINDOW = 10 * 60_000;
// The push key seals a title of 100 characters and a text of 240 at most, and APNs takes 4 KB of payload.
const PUSH_SEALED = /^[A-Za-z0-9+/=]{40,3000}$/;

// `rooms` keeps strangers off the relay: only these Macs can connect. `tap` sees each frame, for the check. `push` sends
// to Apple: from APNS_KEY, APNS_KEY_ID and APNS_TEAM_ID in the environment (relay.yonder.so has them), else none.
export function serveRelay(port: number, { rooms, tap, silent = SILENT, push = pushFromEnv() }: { rooms?: string[]; tap?: (frame: Uint8Array) => void; silent?: number; push?: Apns } = {}) {
  const pushes = new Map<string, { start: number; n: number }>();
  // POST /push {device, sealed}: the room of the token is the pairing, so a bridge can push only with its own token. The
  // relay keeps no device token and writes nothing: the count of the window is all that stays, in memory.
  async function pushOf(req: Request) {
    const token = req.headers.get("x-yonder-token") ?? "";
    const room = token.length >= 32 ? await roomOf(token) : "";
    if (!room || (rooms?.length && !rooms.includes(room))) return text(403, "Forbidden");
    if (!push) return text(501, "This relay sends no pushes.");
    const { device, sealed } = await req.json().catch(() => ({}));
    if (typeof device !== "string" || !/^[0-9a-f]{64,200}$/i.test(device) || typeof sealed !== "string" || !PUSH_SEALED.test(sealed)) return text(400, "A push needs a device token and a sealed text.");
    const now = Date.now();
    if (pushes.size > 10_000) for (const [k, w] of pushes) if (now - w.start > PUSH_WINDOW) pushes.delete(k);
    const over = ([[`${room} ${device}`, PUSH_LIMIT], [device, PUSH_PHONE_LIMIT]] as const).filter(([key, limit]) => {
      let w = pushes.get(key);
      if (!w || now - w.start > PUSH_WINDOW) pushes.set(key, (w = { start: now, n: 0 }));
      return ++w.n > limit;
    });
    if (over.length) return text(429, "Too many pushes. Try again in a few minutes.");
    const sent = await push(device, sealedPush(sealed)).catch((e: Error) => ({ status: 502, reason: e.message }));
    // Always 200 with the status and the reason of Apple in the body: Cloudflare puts its own page in place of a 5xx.
    return Response.json(sent);
  }
  const hosts = new Map<string, ServerWebSocket<Peer>>();
  const phones = new Map<number, ServerWebSocket<Peer>>();
  const phonesOf = (room: string) => [...phones.values()].filter((p) => p.data.room === room);
  // The room of each connector id, and the requests of the connectors that wait for the answer of their bridge.
  const connectors = new Map<string, string>();
  const waiting = new Map<number, { room: string; done: (res: Response) => void }>();
  // The bridge of the room, if it sent a frame in time.
  const live = (room: string) => {
    const host = hosts.get(room);
    return host && Date.now() - host.data.seen < silent ? host : undefined;
  };
  let next = 0;
  const toMac = (mac: ServerWebSocket<Peer>, data: string | Uint8Array) => {
    if (data.length >= LARGE) mac.send(JSON.stringify({ next: data.length }));
    mac.send(data);
  };
  // A request of a Claude connector goes to its bridge over the open socket of the bridge, so it needs no new
  // connection to the computer.
  async function forward(id: string, req: Request, url: URL) {
    const room = connectors.get(id);
    const mac = room && live(room);
    if (!room || !mac) return text(503, "The computer of this connector is offline. Open Yonder on it, then try again.");
    const n = ++next;
    const headers = Object.fromEntries([...req.headers].filter(([k]) => !LOCAL.test(k)));
    const body = req.method === "GET" || req.method === "HEAD" ? "" : await req.text();
    return new Promise<Response>((resolve) => {
      const timer = setTimeout(() => done(text(504, "The computer did not answer in time.")), CONNECTOR_TIME);
      const done = (res: Response) => (clearTimeout(timer), waiting.delete(n), resolve(res));
      waiting.set(n, { room, done });
      toMac(mac, JSON.stringify({ http: n, method: req.method, path: url.pathname + url.search, origin: `https://${req.headers.get("host")}`, headers, body }));
    });
  }
  return Bun.serve<Peer>({
    port,
    maxRequestBodySize: CONNECTOR_BODY,
    async fetch(req, server) {
      const url = new URL(req.url);
      if (url.pathname === "/privacy") return new Response(Bun.file(new URL("privacy.html", import.meta.url)));
      if (url.pathname === "/push" && req.method === "POST") return pushOf(req);
      const c = url.pathname.match(CONNECTOR);
      if (c) return forward(c[1] ?? c[2], req, url);
      const host = url.pathname === "/host";
      if (!host && url.pathname !== "/phone") return new Response("Yonder relay", { status: url.pathname === "/" ? 200 : 404 });
      const token = req.headers.get("x-yonder-token") ?? url.searchParams.get("token") ?? "";
      const room = host ? (token.length >= 32 ? await roomOf(token) : "") : (url.searchParams.get("room") ?? "");
      if (!/^[\w-]{22}$/.test(room) || (host && rooms?.length && !rooms.includes(room))) return new Response("Forbidden", { status: 403 });
      const device = url.searchParams.get("device")?.slice(0, 32) || undefined;
      // The app version of a phone or of a bridge, for the statistics.
      const app = url.searchParams.get("app")?.slice(0, 40) || undefined;
      const country = req.headers.get("cf-ipcountry") || undefined;
      const data = { room, id: ++next, host, seen: Date.now(), connector: host ? await connectorOf(token) : undefined, device, app, country };
      return server.upgrade(req, { data }) ? undefined : new Response("Use a WebSocket", { status: 426 });
    },
    websocket: {
      // An image from the phone is 20 MB at most, and a long conversation is a few MB.
      maxPayloadLength: 64 << 20,
      backpressureLimit: 64 << 20,
      closeOnBackpressureLimit: true,
      // Frees the socket of a Mac that sleeps. The phones see it as offline after `silent` already.
      idleTimeout: 60,
      open(ws) {
        const { room, id, host, device, app, country } = ws.data;
        if (host) {
          // The bridge connects again after a drop. The phones then start new sessions with it.
          const old = hosts.get(room);
          hosts.set(room, ws);
          connectors.set(ws.data.connector!, room);
          stat(room, { event: "open", role: "host", key: id, app, country });
          old?.close(4000, "Another bridge took the room");
          for (const p of phonesOf(room)) p.close(4004, "The Mac connected again");
        } else if (!live(room)) {
          ws.close(4004, "The Mac is offline");
          stat(room, { event: "refused", role: "phone", device, app, country });
        } else {
          phones.set(id, ws);
          stat(room, { event: "open", role: "phone", key: id, device, app, country });
          hosts.get(room)!.send(JSON.stringify({ open: id }));
        }
      },
      message(ws, msg) {
        const { room, id, host } = ws.data;
        // Each frame of the bridge shows that it is alive, not only a ping.
        if (host) ws.data.seen = Math.max(ws.data.seen, Date.now());
        if (!host) {
          if (typeof msg === "string") return;
          const mac = live(room);
          if (!mac) return ws.close(4004, "The Mac is offline");
          tap?.(msg);
          const out = new Uint8Array(4 + msg.length);
          new DataView(out.buffer).setUint32(0, id);
          out.set(msg, 4);
          toMac(mac, out);
        } else if (typeof msg !== "string") {
          tap?.(msg.subarray(4));
          const phone = phones.get(new DataView(msg.buffer, msg.byteOffset).getUint32(0));
          if (phone?.data.room === room) phone.send(msg.subarray(4));
        } else if (msg === "ping") {
          ws.send("pong");
        } else {
          try {
            const { close, reason, http, status, headers, body, next } = JSON.parse(msg);
            if (typeof next === "number") ws.data.seen = allow(ws.data.seen, next);
            // Only the bridge of the room answers a request of its connector.
            const req = waiting.get(http);
            if (req?.room === room) {
              const kept = Object.entries(headers ?? {}).filter(([k]) => !LOCAL.test(k) && !UNSAFE.test(k)) as [string, string][];
              req.done(new Response(body ?? "", { status, headers: [...kept, ["content-security-policy", CSP]] }));
            }
            const phone = phones.get(close);
            if (phone?.data.room === room) phone.close(4003, String(reason ?? "Closed by the Mac").slice(0, 120));
          } catch {}
        }
      },
      close(ws, code, reason) {
        const { room, id, host } = ws.data;
        if (!host) {
          // A refused phone was never in `phones`, and its refusal is already in the statistics.
          if (!phones.delete(id)) return;
          stat(room, { event: "close", role: "phone", key: id, code, reason: reason.slice(0, 120) });
          hosts.get(room)?.send(JSON.stringify({ close: id }));
        } else {
          stat(room, { event: "close", role: "host", key: id, code, reason: reason.slice(0, 120) });
          if (hosts.get(room) !== ws) return;
          hosts.delete(room);
          connectors.delete(ws.data.connector!);
          for (const req of waiting.values()) if (req.room === room) req.done(text(502, "The computer went offline."));
          for (const p of phonesOf(room)) p.close(4004, "The Mac is offline");
        }
      },
    },
  });
}

function pushFromEnv() {
  const { APNS_KEY, APNS_KEY_ID, APNS_TEAM_ID, APNS_TOPIC } = process.env;
  return APNS_KEY && APNS_KEY_ID && APNS_TEAM_ID ? apns(APNS_KEY, APNS_KEY_ID, APNS_TEAM_ID, APNS_TOPIC || undefined) : undefined;
}

if (import.meta.main) {
  const server = serveRelay(Number(process.env.PORT ?? 8080), { rooms: process.env.ROOMS?.split(",").filter(Boolean) });
  console.log(`Yonder relay on port ${server.port}`);
}
