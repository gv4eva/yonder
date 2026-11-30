// Puts an "Open in Yonder" button next to "New issue" on each GitHub issue page. The button opens
// yonder://issue?url=<the issue>, and Yonder shows its card, where the user starts the task with Touch ID
// (bridge/link.ts). GitHub changes pages without a load and draws the header again, so a watch puts the button back.
const MINE = "open-in-yonder";

function place() {
  const m = location.pathname.match(/^\/([A-Za-z0-9-]+)\/([A-Za-z0-9._-]+)\/issues\/(\d+)\/?$/);
  const href = m ? `yonder://issue?url=${encodeURIComponent(`https://github.com/${m[1]}/${m[2]}/issues/${m[3]}`)}` : "";
  // The header has its actions twice, one set for each screen width, so each "New issue" gets a button.
  const news = href ? [...document.querySelectorAll('[data-testid="issue-header"] a[href$="/issues/new/choose"]')] : [];
  const mine = [...document.querySelectorAll(`.${MINE}`)];
  if (mine.length === news.length && mine.every((b) => b.getAttribute("href") === href)) return;
  mine.forEach((b) => b.remove());
  for (const next of news) {
    const button = next.cloneNode(true);
    button.removeAttribute("target");
    button.setAttribute("href", href);
    button.dataset.variant = "default";
    button.classList.add(MINE);
    button.style.marginRight = "8px";
    const label = button.querySelector('[data-component="text"]') ?? button;
    label.textContent = "Open in Yonder";
    next.before(button);
  }
}

let queued = false;
new MutationObserver(() => {
  if (queued) return;
  queued = true;
  requestAnimationFrame(() => ((queued = false), place()));
}).observe(document.documentElement, { childList: true, subtree: true });
place();
