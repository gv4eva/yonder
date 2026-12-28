// The promotion of a staging version to production: `bun run promote [version] [--dry-run]`, and the workflow
// promote.yml. Production is the public release: the App Store, Google Play, and the production channel of the update
// server for the Mac, Linux and Windows copies. The steps, in order:
//   1. The version must be a released staging version: its tag v<version> exists (the tag job of release.yml).
//   2. The update server: the production channel of mac, linux and windows gets the version, for all installs. Each copy
//      then shows Update (no native update installs by itself). The release v<version> of heyyonder/yonder becomes a
//      full release (github-release.ts), so releases/latest on GitHub is this version.
//   3. The App Store: the editable App Store version gets the version of the newest TestFlight build at or under the
//      version, the build, "After approval", and a submission for review. An approved version that waits for its
//      release (PENDING_DEVELOPER_RELEASE) is released first. The step skips, with a note, when that build is live
//      already (no new iPhone build) or when a version is still in review. It stops when that build is older than the code
//      of the version, because an approved build cannot come back.
//   4. Google Play: the bundle of the version goes to the production track, for all users. It needs a service
//      account: GOOGLE_PLAY_KEY (the JSON, or its base64) or ~/.config/yonder/google-play.json. With no production
//      access yet, the step skips with a note.
// "release" on the push of main to a version (promote.yml) runs it. --ios does only step 3, and --computers only step 2,
// the one step that a rollback can undo.
// --dry-run sends only the reads (GET), and prints each change that it does not send. A failed step does not stop the
// steps after it, except the version, and the command then exits with 1.
// See "Production" in docs/wiki/install.md.
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { behind, filesOf, version as headVersion } from "./version";

const root = import.meta.dir;
const dry = process.argv.includes("--dry-run");
const iosOnly = process.argv.includes("--ios");
const computersOnly = process.argv.includes("--computers");
const version = process.argv.slice(2).find((a) => !a.startsWith("--")) ?? headVersion(root);
const NOTES = "Fixes and small improvements."; // What's New of the App Store and the release notes of Google Play
const APP_ID = "6818920603"; // the app in App Store Connect
const PACKAGE = "so.yonder";
const config = join(homedir(), ".config/yonder");

const env = (file: string) =>
  Object.fromEntries(
    readFileSync(join(config, file), "utf8")
      .split("\n")
      .filter((line) => /^[A-Z0-9_]+=/.test(line))
      .map((line) => [line.slice(0, line.indexOf("=")), line.slice(line.indexOf("=") + 1).replace(/^"(.*)"$/, "$1")]),
  );
const num = (v: string) => v.split(".").map(Number);
const older = (a: string, b: string) => {
  const [x, y] = [num(a), num(b)];
  for (let i = 0; i < 3; i++) if (x[i] !== y[i]) return x[i] < y[i];
  return false;
};
const b64u = (data: string | ArrayBuffer) => Buffer.from(data as ArrayBuffer).toString("base64url");

// A signed token (JWT) for App Store Connect (ES256) or Google (RS256). WebCrypto signs ECDSA as r||s, which JWT wants.
async function jwt(alg: "ES256" | "RS256", pem: string, header: object, claims: object) {
  const der = Buffer.from(pem.replace(/-----[^-]+-----|\s/g, ""), "base64");
  const algo = alg === "ES256" ? { name: "ECDSA", namedCurve: "P-256" } : { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" };
  const key = await crypto.subtle.importKey("pkcs8", der, algo, false, ["sign"]);
  const data = `${b64u(JSON.stringify({ alg, typ: "JWT", ...header }))}.${b64u(JSON.stringify(claims))}`;
  const sig = await crypto.subtle.sign(alg === "ES256" ? { name: "ECDSA", hash: "SHA-256" } : "RSASSA-PKCS1-v1_5", key, new TextEncoder().encode(data));
  return `${data}.${b64u(sig)}`;
}

// One HTTP call. A dry run sends a GET, and prints any other call with its body.
async function call(token: string, method: string, url: string, body?: unknown, raw?: Blob) {
  if (dry && method !== "GET") {
    console.log(`  would ${method} ${url}${body ? ` ${JSON.stringify(body)}` : raw ? ` (${raw.size} bytes)` : ""}`);
    return { data: { id: "<new>" }, id: "<new>" };
  }
  const res = await fetch(url, {
    method,
    headers: { authorization: `Bearer ${token}`, "content-type": raw ? "application/octet-stream" : "application/json" },
    body: raw ?? (body ? JSON.stringify(body) : undefined),
  });
  const text = await res.text();
  if (!res.ok) throw new Error(`${method} ${url}: ${res.status} ${text.slice(0, 400)}`);
  return text ? JSON.parse(text) : {};
}

async function updateServer() {
  const { register, read } = await import("./updates/state");
  // Production gets only a build that staging ran: the one that it runs now, or an older one whose files are all on its
  // GitHub release. A staging build that failed on one platform has a tag (the first upload makes it), but that platform
  // has no files of the version.
  const staging = (await read()).staging ?? {};
  const { REPO } = await import("./github-release");
  const assets: string[] = JSON.parse(execFileSync("gh", ["release", "view", `v${version}`, "--repo", REPO, "--json", "assets"], { encoding: "utf8" })).assets.map((a: { name: string }) => a.name);
  const ready = (["mac", "linux", "windows"] as const).filter((p) => staging[p]?.version === version || filesOf(p, version).every((f) => assets.includes(f)));
  if (!ready.length) throw new Error(`Staging ran no build of ${version} on mac, linux or windows.`);
  for (const p of ["mac", "linux", "windows"] as const) {
    if (!ready.includes(p)) console.log(`  skipped ${p}: its files of ${version} are not on the release`);
    else if (dry) console.log(`  would set production ${p} to ${version}`);
    else await register(p, version, "production", 100);
  }
  if (dry) console.log(`  would make the release v${version} of ${REPO} a full release`);
  else {
    // The notes of the stable release: each merged pull request since the last stable release (GitHub's generated
    // notes start from the latest full release), so the Releases page is the changelog.
    const notes = JSON.parse(execFileSync("gh", ["api", `repos/${REPO}/releases/generate-notes`, "-f", `tag_name=v${version}`], { encoding: "utf8" })).body;
    execFileSync("gh", ["release", "edit", `v${version}`, "--repo", REPO, "--prerelease=false", "--latest", "--notes", notes], { stdio: "inherit" });
  }
}

async function appStore() {
  const r = env("release.env");
  const now = Math.floor(Date.now() / 1000);
  const token = await jwt("ES256", readFileSync(r.APPLE_API_KEY_PATH, "utf8"), { kid: r.APPLE_API_KEY }, { iss: r.APPLE_API_ISSUER, iat: now, exp: now + 1200, aud: "appstoreconnect-v1" });
  const api = (method: string, path: string, body?: unknown) => call(token, method, `https://api.appstoreconnect.apple.com/v1/${path}`, body);

  // The iPhone app builds only when ios/ changes, so the newest TestFlight build at or under the version is its app.
  type Build = { id: string; attributes: { version: string; expired: boolean } };
  const builds: Build[] = (await api("GET", `builds?filter[app]=${APP_ID}&filter[processingState]=VALID&filter[expired]=false&sort=-uploadedDate&limit=50`)).data;
  const build = builds.filter((b) => !older(version, b.attributes.version)).sort((a, b) => (older(a.attributes.version, b.attributes.version) ? 1 : -1))[0];
  if (!build) throw new Error(`TestFlight has no build at or under ${version}.`);
  const ios = build.attributes.version;
  console.log(`  the TestFlight build ${ios}`);

  // App Store Connect attaches only a build with the same version, so the editable version takes the version of the build.
  type Version = { id: string; attributes: { versionString: string; appStoreState: string } };
  const list = async (): Promise<Version[]> => (await api("GET", `apps/${APP_ID}/appStoreVersions?filter[platform]=IOS&limit=10`)).data;
  let versions = await list();
  // A promotion is a public release, so an approved version that waits for its release goes out first.
  const approved = versions.find((v) => v.attributes.appStoreState === "PENDING_DEVELOPER_RELEASE");
  if (approved) {
    await api("POST", "appStoreVersionReleaseRequests", { data: { type: "appStoreVersionReleaseRequests", relationships: { appStoreVersion: { data: { type: "appStoreVersions", id: approved.id } } } } });
    console.log(`  released the approved App Store version ${approved.attributes.versionString}`);
    for (let i = 0; i < 30 && !dry; i++) {
      versions = await list();
      if (!versions.some((v) => ["PENDING_DEVELOPER_RELEASE", "PROCESSING_FOR_APP_STORE"].includes(v.attributes.appStoreState))) break;
      await Bun.sleep(10_000);
    }
    if (dry) versions = versions.filter((v) => v !== approved);
  }
  const busy = versions.find((v) => ["WAITING_FOR_REVIEW", "IN_REVIEW", "PENDING_DEVELOPER_RELEASE", "PROCESSING_FOR_APP_STORE"].includes(v.attributes.appStoreState));
  if (busy) return console.log(`  skipped: the App Store version ${busy.attributes.versionString} is ${busy.attributes.appStoreState}. The next release sends the newer build.`);
  // The iPhone app builds only when ios/ changes, so most releases have no new iPhone build.
  // A paired iPhone gets a newer screen over the air, so a live build is old only when its native code is.
  const live = versions.some((v) => v.attributes.versionString === ios && v.attributes.appStoreState === "READY_FOR_SALE");
  const old = behind(ios, tagged ? `v${version}` : "HEAD");
  if (live && !old.some((f) => f.startsWith("ios/"))) return console.log(`  skipped: ${ios} is live already, and no newer iPhone build is out`);
  if (old.length)
    throw new Error(
      `the newest iPhone build is ${ios}, and ${old.length} files of the iPhone app changed after it, such as ${old.slice(0, 3).join(", ")}. Nothing went to Apple. ` +
        `Build the iPhone app of this version first (the dispatch with client_payload[phones]=true, see release.yml), then run the promotion again with --ios.`,
    );
  // READY_FOR_REVIEW: the version is in a draft submission, for example with subscriptions. The
  // submission then sends the subscriptions with it.
  const editable = versions.find((v) => ["PREPARE_FOR_SUBMISSION", "READY_FOR_REVIEW", "DEVELOPER_REJECTED", "REJECTED", "METADATA_REJECTED", "INVALID_BINARY"].includes(v.attributes.appStoreState));
  let id = editable?.id;
  // "After approval": the version goes live when Apple approves it, with no click.
  if (!editable) id = (await api("POST", "appStoreVersions", { data: { type: "appStoreVersions", attributes: { platform: "IOS", versionString: ios, releaseType: "AFTER_APPROVAL" }, relationships: { app: { data: { type: "apps", id: APP_ID } } } } })).data.id;
  else await api("PATCH", `appStoreVersions/${id}`, { data: { type: "appStoreVersions", id, attributes: { versionString: ios, releaseType: "AFTER_APPROVAL" } } });
  console.log(`  the App Store version ${editable ? `${editable.attributes.versionString} (${editable.attributes.appStoreState})` : "is new"} becomes ${ios}`);
  await api("PATCH", `appStoreVersions/${id}/relationships/build`, { data: { type: "builds", id: build.id } });
  // Apple refuses the review of an update with no "What's New" (whatsNew).
  type Loc = { id: string; attributes: { whatsNew: string | null } };
  const locs: Loc[] = dry && !editable ? [] : (await api("GET", `appStoreVersions/${id}/appStoreVersionLocalizations`)).data;
  for (const l of locs.filter((l) => !l.attributes.whatsNew?.trim()))
    await api("PATCH", `appStoreVersionLocalizations/${l.id}`, { data: { type: "appStoreVersionLocalizations", id: l.id, attributes: { whatsNew: NOTES } } });

  // A submission that waits (a draft) is used again, because the app can have only one.
  const open = (await api("GET", `reviewSubmissions?filter[app]=${APP_ID}&filter[platform]=IOS&filter[state]=READY_FOR_REVIEW,UNRESOLVED_ISSUES`)).data[0];
  const submission = open?.id ?? (await api("POST", "reviewSubmissions", { data: { type: "reviewSubmissions", attributes: { platform: "IOS" }, relationships: { app: { data: { type: "apps", id: APP_ID } } } } })).data.id;
  const items: { relationships?: { appStoreVersion?: { data?: { id: string } } } }[] = open ? (await api("GET", `reviewSubmissions/${submission}/items?include=appStoreVersion`)).data : [];
  if (!items.some((i) => i.relationships?.appStoreVersion?.data?.id === id))
    await api("POST", "reviewSubmissionItems", { data: { type: "reviewSubmissionItems", relationships: { reviewSubmission: { data: { type: "reviewSubmissions", id: submission } }, appStoreVersion: { data: { type: "appStoreVersions", id } } } } });
  await api("PATCH", `reviewSubmissions/${submission}`, { data: { type: "reviewSubmissions", id: submission, attributes: { submitted: true } } });
}

async function googlePlay() {
  const file = join(config, "google-play.json");
  const raw = process.env.GOOGLE_PLAY_KEY?.trim() || (existsSync(file) ? readFileSync(file, "utf8") : "");
  if (!raw)
    throw new Error(
      "No Google Play service account. In Google Cloud, make a service account with a JSON key, invite its email in the Play Console " +
        "(Users and permissions) with the release permissions for Yonder, and save the key as ~/.config/yonder/google-play.json.",
    );
  const key = JSON.parse(raw.startsWith("{") ? raw : Buffer.from(raw, "base64").toString());
  const now = Math.floor(Date.now() / 1000);
  const assertion = await jwt("RS256", key.private_key, {}, { iss: key.client_email, scope: "https://www.googleapis.com/auth/androidpublisher", aud: key.token_uri, iat: now, exp: now + 600 });
  const grant = await fetch(key.token_uri, { method: "POST", body: new URLSearchParams({ grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer", assertion }) });
  if (!grant.ok) throw new Error(`Google did not give a token: ${grant.status} ${await grant.text()}`);
  const token: string = (await grant.json()).access_token;

  // The bundle of this version. Its version code comes from the version (tauri: major * 1000000 + minor * 1000 + patch).
  const [major, minor, patch] = num(version);
  const code = String(major * 1_000_000 + minor * 1000 + patch);
  const aab = join(root, "android/gen/android/app/build/outputs/bundle/universalRelease/app-universal-release.aab");
  if (dry) console.log(`  would build the bundle of ${version} (bun run play), version code ${code}`);
  else {
    if (headVersion(root) !== version) throw new Error(`This checkout is ${headVersion(root)}, not ${version}. Run the Promote workflow, or check out v${version} first.`);
    execFileSync("bun", ["run", "play"], { cwd: root, stdio: "inherit" });
  }
  const base = `https://androidpublisher.googleapis.com/androidpublisher/v3/applications/${PACKAGE}/edits`;
  const edit = (await call(token, "POST", base)).id;
  await call(token, "POST", `https://androidpublisher.googleapis.com/upload/androidpublisher/v3/applications/${PACKAGE}/edits/${edit}/bundles?uploadType=media`, undefined, dry ? new Blob([]) : Bun.file(aab));
  await call(token, "PUT", `${base}/${edit}/tracks/production`, { track: "production", releases: [{ name: version, versionCodes: [code], status: "completed", releaseNotes: [{ language: "en-US", text: NOTES }] }] });
  await call(token, "POST", `${base}/${edit}:commit`);
}

console.log(`Promote ${version} to production${dry ? " (dry run: no change is sent)" : ""}.`);
const tagged = Bun.spawnSync(["git", "rev-parse", "-q", "--verify", `refs/tags/v${version}`], { cwd: root }).success;
if (!tagged) {
  console.error(`${version} is not a released staging version: the tag v${version} does not exist. Release it to staging first (git fetch --tags if it is on GitHub only).`);
  if (!dry) process.exit(1);
  console.log("  a real promotion stops here.");
}
let failed = false;
const steps = [["The update server", updateServer], ["The App Store", appStore], ["Google Play", googlePlay]] as const;
for (const [name, step] of steps.filter(([n]) => (!iosOnly || n === "The App Store") && (!computersOnly || n === "The update server"))) {
  console.log(`${name}:`);
  try {
    await step();
    console.log(`  ${dry ? "checked" : "done"}`);
  } catch (e) {
    const message = (e as Error).message;
    // Google Play refuses the production track until the account has production access (a step in the Play Console).
    if (name === "Google Play" && message.includes("Precondition check failed")) console.log("  skipped: Google Play gives no production access yet (Play Console)");
    else (failed = true), console.error(`  failed: ${message}`);
  }
}
process.exit(failed ? 1 : 0);
