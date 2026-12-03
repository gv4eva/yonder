# Yonder Preview

Yonder Preview shows a web site of the Mac, such as the dev server of an agent, on the phone at a private HTTPS
address. The last section is the connector for the Claude app. The code: `bridge/preview.ts`, the `preview` tool in
`bridge/main.ts`, `bridge/setup-tunnel.ts`, `bridge/remote.ts`, `bridge/upload.ts`, `relay/main.ts`.

## The tunnel

- **A Cloudflare Tunnel brings the previews to the Mac.** An edge near the user is fast, and people trust Cloudflare.
  Through an own edge on another continent, a page took 7 s. Through Cloudflare, the same page takes 0.7 s.
- **Cloudflare can read the pages.** Cloudflare ends HTTPS. The own edge read only the SNI name, but it was too slow.
- **A preview address has one level, `<label>-<name>.yonder.so`.** The free certificate of Cloudflare covers only one
  level, and a second level costs $10 each month. So a label has 48 characters at most, to fit in one DNS label.
- **The proxy removes the headers of Cloudflare (`cf-*`, `x-forwarded-*`).** With `X-Forwarded-Proto`, Django and
  Next.js make `https://localhost` links.
- **Each answer gets `private` in its `Cache-Control`.** Else Cloudflare keeps a page, and gives it to a browser with
  no cookie.
- **The token of the tunnel goes to `cloudflared` in its environment, never in its arguments or in a log.** Each
  process of the Mac can read the arguments of a process, and the token takes each name of the tunnel.
- **Each computer gets its tunnel from yonder.so, with a sign-in and no setup (`giveTunnel` in `src/account.ts`).**
  `bun run setup-tunnel` is not for a user: it needs the Cloudflare login of the owner of the domain. Its wildcard
  `*.yonder.so` belongs to the first tunnel, so the script stops on a second computer.
- **An account gets tunnels for 10 computers at most.** Each computer takes one DNS record, and the Free plan of the
  zone allows 200 records. Cloudflare gives 1,000 tunnels free, then asks $4.50 for each tunnel each month.

## What goes out, and when

- **The caller asks the user before it opens a closed tunnel.** The question comes each time that the tunnel of a
  site is closed. Else a link in a chat opens a closed tunnel again with no question. An address that the user typed
  needs no yes. The Mac opens a site from localhost, so it never asks.
- **Limit: the yes is a rule for the caller, not a lock.** The bridge trusts `confirmed: true` from each caller, and
  the action `add` of `preview` opens a tunnel with no question.
- **An agent cannot open a site by itself.** `preview` with `open` and `url` from an agent, or from another program on
  the Mac, returns `opens: false`. The agent names the URL in its final message, and the user opens it from the chat.
  Else the site covers the work of the user in Yonder. A voice agent in a call still opens one.
- **A key opens a preview one time, then it becomes an `HttpOnly` cookie for that one name.** The app removes the key
  from the result before the voice agent gets it (`showSite` in `src/bridge.ts`). A share link goes to the clipboard.
- **A preview ends one minute after its server stops, and after 30 minutes with no request (`IDLE`).** So a tunnel
  never stays open to a server that the user does not use. A preview with a share link stays until the share ends.
- **A port of Yonder itself has no preview (`ownPort`).** The proxy sends the Host that the bridge expects. Else a
  tunnel of the bridge port gives the tools of the bridge to each person with the link.
- **The remote debugging port of a browser is never a site.** That port gives control of the browser.
- **Only a server that answers with a web page is a site.** The scan finds each process that listens in a project
  folder. Else the Android emulator (`netsimd`) in a worktree shows as a site with no title.
- **A site with no scheme and no port, such as `example.com`, gets https.** On http, such a site sends the browser to
  its https address, out of the tunnel.
- **On the phone, a preview opens in the browser inside Yonder, not in a frame of the screen.** A call goes on. In a
  frame, iOS blocks the cookie of the tunnel (`__Host-yonder`), because it is a cookie of another site. The default
  permission of the opener plugin refuses that browser, so the capabilities allow `https://*.yonder.so/*` in it.
- **The worker prompt tells each agent to start its dev server in a new session.** Else the server stops with the
  task. The Mac has no `setsid` command, so the prompt names Python `os.setsid`.

## Limits

- **Fonts can fail to load in a preview.** A link from the `node_modules` of a worktree puts them outside the allow
  list of Vite. A site that calls a second local server, such as an API on port 8000, shows no data in a preview.
- **An HTTPS server with a self-signed certificate, such as a router, does not work yet.**
- **Email Address Obfuscation of Cloudflare, on for yonder.so, also changes the email addresses in a preview.**
- **Not built:** Live View (a WebRTC video of the browser of the agent), and a tunnel in the user's own domain.

## Yonder in the Claude app

- **The connector goes through the relay, at `https://mcp.yonder.so/<id>`.** Anthropic's servers call a connector, not
  the phone, so it needs a public address. The relay gives one to each computer, with no tunnel and no cost.
- **The relay can read these requests and their answers.** The servers of Claude cannot encrypt end to end, so the
  relay ends HTTPS for them. It does not log or keep them, and `relay/README.md` says so to the user.
- **The relay is slower than the tunnel: on another continent, it added about 180 ms to each request of Claude.**
- **The old addresses still work, with no redirect.** A client can fail to follow a redirect of a POST, or drop the
  token. So a connector on `https://tunnel.yonder.so/<id>/mcp` needs no new sign-in. The first address, through the
  tunnel of Yonder Preview, also works on a Mac with `bun run setup-tunnel`. The tokens are the same for each.
- **The OAuth metadata uses the name and the path that the client called.** The client of the MCP SDK checks that the
  resource matches its address. `bun bridge/remote.ts` checks both paths.
- **The id is a hash of the token of the relay, with another prefix than the room (`connectorOf`).** So only the
  bridge with the token can take the id, and a phone that knows the room does not know the address.
- **The address is not the lock: the token is the only lock on the agents.** The bridge is an OAuth 2.1
  authorization server. `remote.json` keeps only the hash of each token, and each answer has `no-store`. The token
  does not expire, because there are no refresh tokens: `connect_claude` with `revoke` ends each token.
- **Add to Claude uses a link of claude.ai that fills in Add custom connector, and it ends in `#no_universal_links`.**
  Anthropic does not document the link, so it can stop working. The Claude app on the iPhone takes the plain link but
  opens no form for it. With the ending, the form opens filled in.
- **The MCP page asks for Face ID or Touch ID each time that it opens, and makes no code before a yes.** A person who
  picks up the open app must not connect a Claude app to the computer. An app with no check (Linux, Windows, an older
  app) and a phone with no passcode open the page with none. The `connect_claude` tool has no such check, because the
  voice agent and the agents use it.
- **The open code goes to the phones as a push when the page of Claude opens.** The user stays in Claude. Only Yonder
  makes a code, so a stranger who opens the page with no open code sends nothing.
- **Each tool has MCP annotations (`READ_ONLY` and `DESTRUCTIVE` in `bridge/main.ts`).** MCP takes a tool with no
  annotations as one that deletes. Then the Claude app can give "approval timed out after 30s; not executed" for
  `build_app` or `message_worker`. That text is not in Yonder. Nobody checked its source in the Claude app.
- **Only a tool that removes or uses a secret has `destructiveHint`.** The Claude app always asks before such a tool,
  with "Allow once" only, also when the user set it to "Always allow" (anthropics/claude-ai-mcp#1032). So
  `close_worker` does not have it: `undo` takes a close back. The app keys "Always allow" on the description of the
  tool and of its inputs. A change of those words asks again once, so change them only for a reason.
- **Each tool description starts with its plain words.** The Claude app finds a tool with a search of the words. So
  `other_computer` does not name `start_worker`: else a search for `start_worker` finds `other_computer` first.
- **A file attached in the Claude app cannot go through a tool call.** Claude sees an attached video only as a file
  name, and inline base64 works only for a small file. So `create_upload` gives one command for its code tool. The
  help page of that sandbox says 30 MB at most, but a test sent a video of 335 MB from it.
- **`send.sh` encrypts the file to this computer, and sends it in parts of 720 KiB as base64 text.** Cloudflare and
  the relay end HTTPS, and the relay takes text of 1 MiB at most for each request, for 60 seconds at most. The sender
  runs in the background, because the code tool ends a command with no output after a few minutes.
- **The voice agents of the app do not get `send_file` or `create_upload`.** In a call, the app already gives the
  attached files. A voice agent would open the attach sheet in place of a message.
