// The first screen of the phone app, until it has a pairing: the link of the computer app, and the scan of the QR code
// of the Welcome screen or of File > Pair Phone on the Mac. A device with no camera, such as the simulator, can paste the link
// of the code instead (bun run sim, bun run emu). See docs/wiki/phone.md.
import { useState } from "react";
import { onBackButtonPress } from "@tauri-apps/api/app";
import { cancel, Format, requestPermissions, scan } from "@tauri-apps/plugin-barcode-scanner";
import { android, isPaired, useReport } from "./bridge";
import { pair, switchPairing } from "./link";
import { word } from "./names";
// ?inline puts the picture in the JS, as in src/Empty.tsx.
import bird from "./empty/wave.svg?inline";

const DOWNLOAD = "yonder.so/download";

// Stops the scan that runs: the X of the scan view, and the back gesture of Android.
let stopScan = () => {};

async function scanCode() {
  // iOS puts a full-screen camera over the page, with no way out. Windowed, the camera is under the page, and
  // the page shows the X. Else the user cannot leave the camera. Android keeps its back gesture.
  const options = { windowed: !android, formats: [Format.QRCode] };
  // The scanner does not ask for the camera on Android, and on iOS it fails at once with "Camera permission denied or
  // not yet requested" while the system asks. So the first scan failed (YONDER-6). Ask first on both.
  if ((await requestPermissions()) !== "granted") throw new Error("Yonder needs the camera to scan the code.");
  // The scanner of Android does not end the promise of a stopped scan, so this promise ends it.
  const back = android ? await onBackButtonPress(() => stopScan()) : undefined;
  try {
    return await new Promise<string>((resolve, reject) => {
      stopScan = () => void cancel().finally(() => reject(new Error("cancelled")));
      // A device with no camera, such as an iPhone app on a Mac with no camera, gets the text of the plugin, which
      // names the simulator (YONDER-A). The paste field shows after it.
      scan(options).then(
        (r) => resolve(r.content),
        (e) => reject(/^No camera available/.test(String(e?.message ?? e)) ? new Error("This device has no camera to scan the code.") : e),
      );
    });
  } finally {
    stopScan = () => {};
    void back?.unregister();
  }
}

// onCancel: the settings show this screen to add another Mac, and Cancel goes back to them. A pairing goes back to them
// too, because the running app moves to the new Mac at once (moveTo in src/link.ts).
export function Pair({ onCancel }: { onCancel?: () => void }) {
  const [busy, setBusy] = useState(false);
  // A pairing that worked shows "Paired" for a moment before the app moves on, so the user does not scan again.
  const [paired, setPaired] = useState(false);
  const [error, setError] = useState("");
  useReport(error);
  // The field for the link shows after a scan that gave no code: no camera, a refusal, or a close of the scanner.
  const [paste, setPaste] = useState(false);
  const [scanning, setScanning] = useState(false);

  async function connect(content: string) {
    if (!content.startsWith("yonder://pair?")) throw new Error("This is not a pairing code of Yonder.");
    setBusy(true);
    // The first pairing of this device starts the first run, and the setup asks for the permissions (src/Setup.tsx).
    if (!isPaired()) localStorage.setItem("permsWait", "1");
    // The app starts again with the pairing, or asks for a restart (`hold.dirty` in src/link.ts).
    const p = await pair(content, android ? "Android" : "iPhone");
    setPaired(true);
    await new Promise((r) => setTimeout(r, 1200));
    if (await switchPairing(p)) {
      setBusy(false);
      setError("Paired. Close Yonder and open it again to use this computer.");
    } else onCancel?.();
  }

  async function run(get: () => Promise<string>) {
    setError("");
    try {
      await connect(await get());
    } catch (e) {
      const message = String((e as Error).message ?? e);
      // The X of the scan view is not an error.
      if (message !== "cancelled") setError(message);
      setPaste(true);
      setBusy(false);
    }
  }

  async function scanAndConnect() {
    setScanning(true);
    try {
      return await scanCode();
    } finally {
      setScanning(false);
    }
  }

  const [copied, setCopied] = useState(false);
  // The share sheet of the system sends the link to the computer. A web view with no share sheet, such as the one of
  // Android, copies the link.
  const share = () => {
    if (navigator.share) return void navigator.share({ url: `https://${DOWNLOAD}` }).catch(() => {});
    void navigator.clipboard?.writeText(`https://${DOWNLOAD}`).catch(() => {});
    setCopied(true);
    setTimeout(() => setCopied(false), 1600);
  };

  // The camera of the scan shows through this view (see .scan-view in app.css). Android puts its own camera over the
  // page, so this view shows on the iPhone only. The alert of the system gives the reason for the camera.
  if (scanning)
    return (
      <div className="scan-view">
        <button className="scan-close" aria-label="Close the camera" onClick={() => stopScan()}>
          <svg viewBox="0 0 24 24" aria-hidden>
            <path d="M6 6l12 12M18 6 6 18" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" />
          </svg>
        </button>
        <i className="scan-frame" />
        <p>Point at the code on your computer</p>
        <button className="scan-link" onClick={() => stopScan()}>
          Enter the link
        </button>
      </div>
    );

  return (
    <main className="pair-screen">
      {/* The bird mascot waves hello. */}
      <img className="logo" src={bird} alt="" draggable={false} />
      <h1>Yonder</h1>
      <p>Talk to your {word.many} from anywhere.</p>
      {/* The computer comes first: its link is plain, to type it there, and Share sends it there. */}
      <span className="pair-url">
        <span>
          <small>For your computer</small>
          {DOWNLOAD}
        </span>
        <button onClick={share}>{copied ? "Copied" : "Share"}</button>
      </span>
      <button className="scan" onClick={() => void run(scanAndConnect)} disabled={busy}>
        {paired ? "Paired" : busy ? "Pairing…" : "Scan the code"}
      </button>
      {onCancel && (
        // A phone with no computer leaves this screen to the demo, the sample tasks of src/demo.ts.
        <button className="pair-cancel" onClick={onCancel} disabled={busy}>
          {isPaired() ? "Cancel" : "Try the demo"}
        </button>
      )}
      {error && <p className="pair-error">{error}</p>}
      {paste && (
        <input
          className="pair-link"
          placeholder="Or paste the yonder://pair link"
          autoCapitalize="off"
          autoCorrect="off"
          disabled={busy}
          onKeyDown={(e) => {
            const link = e.currentTarget.value.trim();
            if (e.key === "Enter") run(async () => link);
          }}
        />
      )}
    </main>
  );
}
