# The data that Yonder collects

This document lists each piece of user data that leaves the computer or the
phone of a user, where it goes, and why. It is the source for the privacy
page of yonder.so. The facts come from the code of the apps, the relay, the
update server and the yonder.so backend.

When a change to the code adds, removes or changes a flow of data, update
this document in the same commit.

## In short

- Yonder has no analytics or tracking in the apps.
- The phone and the computer talk end to end encrypted. The relay sees only
  the metadata.
- The voice of a call goes straight from the phone to the voice provider
  that the user picks, with the user's own key. yonder.so never gets the
  audio or the words.
- yonder.so keeps the account, an encrypted backup of the settings, and the
  feedback that a user sends. A call needs no account.
- Sentry gets the error reports of the apps.
- The web site uses two analytics services: DataFast and OpenAnalytics.

## The flows of data

| Data | Goes to | When | Default |
|---|---|---|---|
| Errors of the apps | Sentry | on an error or a crash | on in the official builds, no switch |
| Connection metadata | relay.yonder.so, then yonder.so | each connection | on |
| Messages between phone and computer | relay.yonder.so, encrypted | always | on |
| Claude connector calls, webhooks | relay.yonder.so, not encrypted | after the user connects them | off |
| Push texts | relay.yonder.so, then Apple (APNs), encrypted | when an agent finishes or waits, a reminder, `notify` | on |
| Install ID and version | updates.yonder.so | every minute to every hour | on |
| Account: email, name, photo | yonder.so | sign-in, account page | needs an account |
| Settings backup | yonder.so, readable by the server | after sign-in | on after sign-in |
| Computer name, relay key | yonder.so, public DNS | after sign-in | on after sign-in |
| A request for the Marketplace list, with no user data | yonder.so | when the Marketplace opens, or an agent uses the `marketplace` tool | on |
| Requests for the pictures and the files of a theme, a pack of sounds or an orb, with no user data | GitHub, yonder.so | when the Marketplace shows a picture, plays a sound of a pack that is not installed, shows an orb that is not installed, or installs a theme, a pack or an orb that the app does not have | user choice |
| Requests for the logo and the sample of a speech model, with no user data | yonder.so | when the Marketplace shows a speech model, or plays its sample | user choice |
| The sound of each dictation and voice note, as one WAV file | OpenRouter, with the key of the computer | when a speech to text model of the Marketplace from OpenRouter is picked | user choice |
| The sound of each dictation, voice note and call, as it comes | Deepgram, with the key of the computer | when Deepgram Nova-3 of the Marketplace with a Deepgram key is picked | user choice |
| The text of each brief for "Listen", and the text of Try it | OpenRouter, with the key of the computer | when a voice of the Marketplace from OpenRouter is picked | user choice |
| The last request and the last answer of each agent, and the task of each new agent with the names of the projects | OpenRouter, then Google, Amazon or Microsoft (Claude Haiku), with zero data retention, with the key of the computer | when an agent starts or ends a turn, and the computer has `OPENROUTER_API_KEY` | user choice |
| A key of OpenRouter, xAI or Deepgram | the `.env` of the computer only | when the user types it on the page of a speech model | user choice |
| Feedback, screenshot, call transcript | yonder.so | when the user sends feedback | user choice |
| Feedback, screenshot, call transcript, once | OpenRouter, then Google or Amazon (Claude Haiku), with zero data retention | when the user sends feedback | user choice |
| An issue with no personal data, written from feedback | GitHub, public | after the triage of the feedback | user choice |
| Call audio, prompts, tool results | xAI | each voice call | on |
| Agent summaries for "Listen" | xAI, or yonder.so for staff | when the user listens | user choice |
| Location | OpenStreetMap, xAI | when the user asks | user choice |
| Previewed dev sites | Cloudflare | when the user opens a preview | user choice |
| Page visits, signed-in user | DataFast, OpenAnalytics | each page of yonder.so | on |

## Errors (Sentry)

- Only the official builds send errors: the apps of the App Store,
  TestFlight, Google Play and `download.yonder.so`. Each app reads the
  DSN of Sentry from `SENTRY_DSN` at build time. A build with no DSN,
  such as a build from source, starts no Sentry client and sends
  nothing.
- **The screen** (Mac, iPhone, Android) sends errors only in release
  builds. It sends the error text, the build, the page address, the user
  agent, the locale and the time zone. It also sends breadcrumbs: clicks,
  console lines, and the method and status of each request. A request
  breadcrumb has no address, so it holds no file path, install ID or query
  string. It sends no IP address and no user ID (`src/main.tsx`).
- **The Mac and iPhone apps** send Rust panics with the version, the OS
  and the device, only from release builds. They record no request
  breadcrumbs. They remove the host name of
  the computer (`server_name`) from each event (`start_sentry` in
  `src-tauri/src/main.rs` and `ios/src/lib.rs`).
- **The Android app** sends crashes with the defaults of `sentry-android`,
  only from release builds.
- **The bridge** sends nothing to Sentry.
- An error text can hold a file path, a project name or an agent name.

## The relay (relay.yonder.so)

- The phone and the computer encrypt each message end to end: P-256 ECDH
  and AES-GCM (`src/link.ts`, `bridge/relay.ts`). The relay cannot read
  them.
- On the same local network, the phone talks to the computer directly, and
  no message goes to the relay.
- The relay sees the IP addresses, the room, the public keys, the size and
  the time of each message and the app version. It keeps
  them in memory only, and writes no log (`relay/main.ts`).
- For each connection, the relay sends a record to yonder.so: the room, the
  role, a short ID of the phone, the app version, the times, the close
  reason, and the country from Cloudflare. It does not send the IP address,
  the city or a position. yonder.so deletes these records after 90
  days. They have no link to an account.
- The relay sends the records with a token. That token cannot read the
  stats of the records. Only staff of yonder.so can read them.
- The Claude connector (`mcp.yonder.so`) and the webhooks are not end to
  end encrypted. The relay and Cloudflare can read the tool calls, the
  results and the webhook bodies. The relay keeps nothing. Both are off
  until the user turns them on.
- An upload from the Claude app is encrypted to the computer. A relay that
  only forwards sees the file name and not the file. The key of the upload
  comes through the connector, so a relay that changes the upload script can
  read the file (`bridge/upload.ts`).

## Push notifications (Apple)

- A push carries the last paragraph of an agent result, a reminder, a
  question for permission, the one-time code of the Claude connector, or
  the title of a 1Password item.
- The computer encrypts the title and the text with the push key of the
  phone (AES-GCM). The phone made that key and gave it to the computer
  over the end to end encrypted link.
- The computer sends the device token and the encrypted text to
  relay.yonder.so. The relay sends them to Apple with the APNs key of
  Yonder. It keeps no device tokens and logs nothing. It counts the
  pushes of each pairing in memory for 10 minutes, for the rate limit.
- Apple and the relay see the device token, the time, and the fixed text
  "Open Yonder to read it.". They cannot read the real text. The phone
  opens it in its notification service extension.
- A computer with its own APNs key (`APNS_KEY_ID` in `.env`) sends
  straight to Apple, and the relay sees nothing.
- Android has no push.

## Updates (updates.yonder.so)

- The apps ask for the newest version with a random install ID and the
  version. The Mac asks every minute while its window is open. Linux and
  Windows ask every hour.
- The update server stores nothing. It uses the ID only to pick a group for
  a staged release (`updates/worker.ts`).
- The iPhone app asks Apple for the newest App Store version, with no ID.

## The Marketplace (yonder.so, GitHub)

- The bridge asks `https://yonder.so/api/marketplace/` for the public list
  of the Marketplace, when the user opens Settings › Marketplace or an
  agent uses the `marketplace` tool. It keeps the list for 10 minutes. The
  request has no account, no install ID and no version
  (`bridge/marketplace.ts`).
- The screen loads the pictures of the list from
  `raw.githubusercontent.com`, and the picture of an author from
  yonder.so. Each server sees the IP address of the device, as for each
  web request.
- For a theme, a pack of sounds or an orb that the app does not have, the
  bridge downloads its files from `raw.githubusercontent.com`. An install sends
  nothing to yonder.so, so yonder.so does not know what a user installs.
- The play button of a pack that is not installed makes the bridge
  download that one file from `raw.githubusercontent.com`. The page of an
  orb that is not installed does the same for its `orb.json`. The bridge
  saves nothing.
- A speech model shows the logo of its maker from yonder.so. Try it of a
  model that is not ready plays its sample: the bridge downloads the file
  from yonder.so, and saves nothing.
- The code of the bridge, not the list, decides where the sound or the
  text of a speech model goes, and which key it sends
  (`bridge/speech.ts`). The list gives only a model id.
- **A speech to text model from OpenRouter**, such as Whisper large v3:
  the bridge sends the sound of each dictation and voice note to
  `openrouter.ai`, as one WAV file at the end, with `OPENROUTER_API_KEY`.
  OpenRouter sends it on to the provider of the model. A phone sends the
  sound to the computer first, through the relay.
- **Deepgram Nova-3 with a key of Deepgram**: the bridge sends the sound
  of each dictation, voice note and call to `api.deepgram.com` while the
  user talks, with `DEEPGRAM_API_KEY`, and gets the words back as they come.
- Each request to OpenRouter names Yonder and `https://yonder.so`, so
  OpenRouter lists Yonder in its apps. It names no user.
- **A voice from OpenRouter**, such as Gemini 2.5 Flash TTS: the bridge
  sends the text of each brief of "Listen", and the text of Try it, to
  `openrouter.ai`, with `OPENROUTER_API_KEY`.
- **The judge**: with `OPENROUTER_API_KEY`, the bridge sends the last
  request and the last answer of each agent to `openrouter.ai`, for Claude
  Haiku to judge if the work is done. It also sends the task of each new
  agent, with the names of the projects, to pick its model, its effort and
  its project. Only endpoints with zero data retention get it. With no
  key, nothing goes, and Close never shows under an answer.
- **A local source**, such as Whisper or Kokoro on this computer, sends
  nothing. Its install downloads the program and the model as the Tools
  section does.
- **The key field** of the page of a speech model writes the key into
  `~/.config/yonder/.env` of the computer. A phone sends it to the
  computer through the relay, encrypted. The key goes only to its service,
  and never to yonder.so.

## The yonder.so account

The backend keeps:

- The email, the first and last name, the date of sign-up, and a profile
  photo of 160 px.
- The old emails of an account, so that Apple and Google sign-in still find
  it.
- The sign-in codes, as a keyed hash only, also for an email that has no
  account. The backend deletes each code after 10 minutes.
- The plan and its Stripe, App Store or Google Play IDs. No card data
  reaches yonder.so.
- The referral code and the bonus time.
- The **total** seconds of calls: all time and this month. There is no
  record for each call, no audio and no words.
- A backup of the settings and the custom screens, after sign-in. The
  profiles are not in it. An older version of Yonder put their names and
  flags there, with no keys, folders or programs, and that list stays for
  the computers that still run that version. The server
  encrypts it with its own key, so the operator can read it. It is not end
  to end encrypted.
- The computer name and the relay key of each computer, for the preview
  tunnel. The name is in a public DNS record, `tunnel-<name>.yonder.so`.
- The feedback that a user sends from the app: the message, a screenshot
  and one call transcript, each when the user adds it. A small model
  (Claude Haiku through OpenRouter, on endpoints that keep no data)
  reads each report once, and can write a public GitHub issue from it
  with no personal data. The report itself stays private.
- The ideas and votes of the feedback board, and the questions of the FAQ
  box. The FAQ questions go to OpenRouter for the answer.
- The emails of the old waitlist.

The backend keeps no IP addresses. Rate limits use the IP for some seconds,
in memory only.

When a user deletes the account, the backend deletes the account, the plan,
the backup, the photo, the tunnels, the old emails, the votes, the ideas and
the feedback reports, and cancels the subscription. It also deletes each
tunnel, its DNS record and its Worker route at Cloudflare. It keeps:

- the Stripe customer and the invoices;
- the waitlist emails, the FAQ questions and the connection records;
- the data that the analytics services already have.

## Voice calls (xAI)

- A call uses the voice provider that the user picks in Settings › Voice,
  such as Grok. The phone connects straight to xAI with a token of 5
  minutes.
- xAI gets the audio of the microphone, the instructions with the lists of
  projects and agents, and the results of each tool, such as agent results
  and the location. The web and X search of xAI are on.
- The bridge makes the token with your own key in
  `~/.config/yonder/.env`. yonder.so is not part of a call: it makes no
  token and counts no call time.
- A call of a voice plugin, such as Pipecat, sends the audio from the phone to your computer, also
  through the relay. The speech to text and the voice run on the
  computer. Only the words go to Claude, for the brain of the call.
- A dictation on the phone with a model of the computer (Settings ›
  Voice › Speech to text) sends the audio from the phone to your
  computer, also through the relay. With Soniox or Deepgram, the computer
  sends it on to that service.

## Speech and location

- **Listen** sends the text of an agent summary to xAI text to speech, with
  the key of the computer. With no key on the computer, a staff account of
  yonder.so sends the text to yonder.so, which speaks it with its own xAI
  key. Another account sends nothing to yonder.so and shows the error of the
  computer (`briefOf` in `src/App.tsx`). With another voice picked in
  Settings › Voice › Text to speech, the text goes only to that voice:
  Kokoro keeps it on the computer, and a voice from OpenRouter sends it
  to OpenRouter. Then the text never goes to yonder.so.
- **Dictation** stays on the device on the Mac. On the iPhone it stays on
  the device when the phone supports it, else it goes to Apple. On Android
  it can go to Google. Linux and the walkie-talkie use local models.
- **Location** goes from the phone to the computer encrypted, only when the
  user asks. The computer sends the latitude and longitude to OpenStreetMap
  for the address. The map cards load map tiles from OpenStreetMap.

## Preview tunnels (Cloudflare)

- After sign-in, the computer keeps a connection to Cloudflare for the
  preview of dev sites.
- Cloudflare ends the HTTPS, so it can read a dev site while a preview is
  open. A preview needs a cookie.

## The web site (yonder.so)

- **DataFast** counts the page visits.
- **OpenAnalytics** counts the page visits. For a signed-in visitor, it
  also gets the user ID and the name, or the email when the user set no
  name. After a purchase, it gets the payment ID.
- The site sets the cookies `sessionid` and `csrftoken`, and keeps the
  theme in the browser.

## Other services

- **Anthropic:** the bridge asks for the usage of the user's own Claude
  login, for the usage bar.
- **1Password, GitHub:** only for tools that the user
  installs.

## Not collected

- No analytics, tracking or usage counters in the apps.
- No call audio and no call words at yonder.so.
- No agent chats at yonder.so or at the relay.
- No call logs or bridge logs leave the computer, except one call transcript
  that the user adds to feedback.

## What other companies keep

How long xAI, Apple, Google and Cloudflare keep what they get is in their
own policies.
