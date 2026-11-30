# Open in Yonder

A Chrome extension that puts an "Open in Yonder" button next to "New issue" on each GitHub issue page. A click opens
Yonder, which shows a card. Start it with Touch ID, and a new task reads the issue and its comments, then waits for you.

To install it, open `chrome://extensions`, turn on Developer mode, click "Load unpacked" and pick this folder.

The button opens `yonder://issue?url=<issue address>` (see `bridge/link.ts`).
