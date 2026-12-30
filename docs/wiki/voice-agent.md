# Voice agent (Grok)

The voice agent talks to the user in a call, and sends each request to an agent with the tools of the bridge. The
code: `src/voice.ts`, `src/App.tsx` (`instructions`), `src/brain.ts`, `bridge/brain.ts`, `bridge/eleven.ts`. The
user docs are in `docs/voice/`.

## The design of the call

- **The audio goes direct from the app to the provider.** The bridge gives only an ephemeral token, so the API key
  stays out of the window. Only the tool calls go to the bridge.
- **Calls are only on the phone.** A computer has no call button, and `toggleCall` starts no call there.
  So the `call` ability of the `phone` tool starts and ends a call on the phone, not on the computer.
  The exception is a test button for the people who work on a voice plugin: a super user with a voice plugin gets a
  phone button at the top right of the Mac (`macCall`). It always starts a call of that plugin (Pipecat first),
  whatever the Model setting is, so a change to a plugin can be tried at the Mac with no phone. Other users see no
  change.
- **A call needs no account and no plan**, only the key of a voice provider in `.env` of the computer.
- **The voice agent only talks.** It does not do the work, and it never waits for an agent: each tool returns at
  once. See `architecture.md`.
- **The state of the agents is in the prompt.** The voice agent then answers with no tool call, and the prompt is
  the memory between calls. A change replaces the prompt, at most each 3 seconds, so the context does not grow.
- **Each call starts a fresh conversation, with no session resumption of xAI.** xAI answers a long conversation
  more slowly: a median of 1.0 s under 20 items, and 2.2 s with 200 to 400. A resumed call starts with about 75.
- **The voice agent remembers nothing after a call.** So a request to act differently "from now on" starts an
  agent in the workspace `yonder`, which changes the prompt or the code (the talk style: `change_talk`).
- **The app sends no message when an agent finishes.** Else Grok says "this agent finished" again and again. The
  exceptions: the agent of the open conversation, and an agent that needs the user, after 4 s of quiet (`QUIET_MS`).
- **The time and the city in the prompt come from the time zone of the computer**, so the app needs no location
  permission. The time changes each minute, so the app sends a new prompt each minute.
- **The call writes its events to `call.log` through the bridge**, because nobody can read the console of the app.
- **The CarPlay call and the watch call are always Grok** (`CarCall.swift`). Their prompt does not change during a
  call, so they say "Agent started." with no number.

## Turns, echo and volume

- **`SILENCE_MS` is 1200, not the 200 ms of xAI.** A pause to think cut 314 of 2,374 turns, 137 of them with a tool
  call on half a request. The estimate of the pauses that stay in one turn: 46% at 1000, and 71% at 1500.
- **These settings of xAI have no effect.** `semantic_vad` cuts the same pause. With `create_response: false`, Grok
  still answers. xAI drops `threshold`, `interrupt_response`, `eagerness` and `smart_turn`. The next step, if
  pauses still cut turns, is manual turns (`turn_detection: null`).
- **The prompt says that words that end with a filler are not the end of a request.** 59% of the cut turns ended
  like that, and 17% of the others. Grok also never fills a pause with a question, because the user feels rushed.
- **After an answer with only tool calls, xAI adds the next words to the same turn**, and repeats the earlier words.
- **One request can come in parts, or two times**: the user stops for a breath, or the speech to text repeats a
  sentence. So the app refuses the same send in 30 seconds (`sent`). A `start_worker` call with the same first
  words in 60 seconds goes to that agent as a message (`lastStart`).
- **The microphone stays open while the voice talks.** If Grok answers its own voice, go back to half duplex.
- **A call on the iPhone never uses the echo cancellation of WebKit** (`getMic`). It puts the voice on the call
  volume, and its gain control works against the side buttons. The cause is not CallKit: the iPhone app has none.
- **The echo cancellation of iOS takes its place on the iPhones that have it** (`iosEcho`). On the others, the
  microphone sends silence while the voice plays on the speaker (`gated`). The voice of the user does not interrupt there.
- **Without the echo cancellation of WebKit, the microphone of an iPhone has no gain control.** So it gets a fixed
  gain of 8, and the bars get 8 times the level (`lift`). Else Grok hears nothing, and the bars hardly move.
- **An iPhone call also has no noise suppression and no Voice Isolation.** WebKit applies `noiseSuppression` only
  with its voice processing: the track settings of a call show no such key. The Mic Mode of iOS (Voice Isolation)
  works only in an app with voice processing, so it does not show for Yonder. The gain of 8 lifts the music of the
  room with the voice. To get them back, the voice processing must come back, with the call volume and the side
  buttons that it brought. Try it again when iOS keeps the voice off the call volume with it.
- **The voice of an iPhone call goes to the loud speaker by an override** (`call_speaker`), while only built-in outputs
  are in the route. Without the echo cancellation of WebKit, iOS 26.2 to 27 move the output to the receiver (WebKit
  bug 326286), and the call sounds like a quiet phone call at the ear. The override never applies over headphones,
  Bluetooth or CarPlay, because it forces the speaker over them. The `speaker:` line of `call.log` gives the route.
- **Yonder has no volume control of its own: no slider.** A linear slider does not sound like even steps. On the
  iPhone, a compressor, a gain of 2.5 and a limiter lift the voice by 7 to 10 dB, with peaks under 0 dBFS.
- **The page cannot keep a call on through an audio interruption of iOS.** The call then ends with code 1006.

## The rules of the prompt and the checks of the app

- **A new request goes to a new agent.** `message_worker` is only for an answer, a correction, or an agent that the
  user names. Else Grok sends new requests to agents that already have other work.
- **In an open conversation, each request goes to its agent.** A command for the app, such as "update the app",
  still calls its own tool. Else it goes to the agent of the conversation.
- **A request that uses what an agent made goes to that agent**, because it knows its files, its dev server and
  its sign-in. A question about earlier work first calls `list_workers` with `query`. Else it starts a new agent.
- **A note goes only to the agent whose own work it is about** (`ROUTING` in `src/routing.ts`). A note with no agent
  number is not a new request, so the rule above does not cover it. Else a decision on prices goes to an agent of the
  same project that only draws the map, and that agent then edits the docs of another one. The text is also in the
  description of `message_worker`, because the Claude app and other MCP clients never see the prompt of a call. It is
  not in `talk.md`, which holds only how the voice talks. Limit: in a call, the first agent of a split note still gets
  the last lines of the call as `context`.
- **One request goes to one agent.** After "no wait" or "I mean", only the later words count. Else both agents get it.
- **Grok says fixed words before the tool call: "Agent 4 started." or "Sent to 3."** The two tools take about
  1.5 s. The median wait for a sound was 0.7 s with the words first, and about 3 s with the call first.
- **The prompt gives the number of the next new agent**, as `freeNum` of the bridge does, because the words come
  before the agent has a number. A second agent in the same 3 seconds can get a correction.
- **The app checks the words against the tool calls of the whole turn** (`wrongWords`). Grok speaks before it
  calls, so the words can promise a tool that it did not call. A check of one response gives two answers.
- **The app refuses a message to a running agent that the talk does not point at** (`busy`). Else that agent stops
  its turn for a task that is not its own. A tool call that comes before the words of the user gets no check.
- **The app adds the last lines of the call to each send** (`context`, which Grok does not see), so the agent knows
  the conversation. A send empties the lines, so no agent gets the words of another agent.
- **Grok puts the facts into the task, not the words that name them**, because a new agent knows nothing of the
  call. After `message_worker`, Grok always says the number: a sent message cannot come back.
- **The rule for "remember" has no example of an older mistake.** Else Grok starts an agent with that example, and
  the agent finds nothing to fix. A note of the app has no example with a real number for the same reason.
- **Grok tells about one agent at a time, with what it did.** An update on all the agents is too much, and the user
  does not look at the screen. Grok offers no next agent: the user can mistake that for a question of the agent.
- **A group of agents is a tab, and "delete" means remove, never close.** Grok calls the tool one time with `tab`,
  and the bridge selects the agents and ignores the worker. Else a group loses agents, or takes the running ones.
- **Grok closes an agent only when the user asks in the latest turn, and "close" alone closes one agent.** Else an
  older "close all the done ones" closes an agent that waits. A closed agent is never news: the user closed it.
- **On the Agents, Completed and Closed tabs, the prompt has only the agents of the project on the screen.** Else
  Grok still tells about the agents of the other projects.
- **`end_call` is a tool of the app.** Else Grok can close an agent when the user says "end call".

## Limits of the providers

- **xAI bills the connected time.** `usage.billable_audio_seconds` is a running total of the call: a sum shows
  about ten times the real cost. Tool results are not billed text inputs (14 text inputs for 151 tool calls).
- **Web search and X search are tools of xAI**, so only a Grok call has them.
- **OpenAI takes and gives PCM16 at 24 kHz only**, so the app converts each frame of the microphone (`to24k`).
- **OpenAI sends no words of the user without a transcription model.** Then the transcript, the context for the
  agents and the `busy` check stop.
- **OpenAI bills tokens for each response, so the app adds them up.** The estimate has no cost of the transcription.
- **An OpenAI session ends after 60 minutes.** Not built: the app does not cut an answer that the user interrupts
  (`conversation.item.truncate`), so OpenAI thinks that the user heard all of it.
- **ElevenLabs keeps the agent and its tools on its side.** So `bridge/eleven.ts` makes one agent and one client
  tool for each tool, and changes them only when they change. The first call takes about 4 s, a later call 0.1 s.
  The bridge never changes the voice or the LLM, so the user can change them in the dashboard of ElevenLabs.
- **ElevenLabs cannot replace the prompt during a call.** A change goes as a `contextual_update` with only the
  changed lines, and a line that is gone does not reach it.
- **ElevenLabs always speaks again after a tool result**, so the app drops that answer when the agent already spoke.
- **ElevenLabs gives no event when the user starts to talk, and no end of a response.** So a loud frame of the
  microphone holds back the news, and after `end_call` the call ends after 2 s with no sound.

## Claude

- **The Claude call has no voice model.** The speech model of Apple on the Mac hears, a brain decides, and
  ElevenLabs speaks. The brain is one lean `claude -p` session for each call (`bridge/brain.ts`), not a full
  agent, because it answers much sooner: see `architecture.md`.
- **The brain gives each whole sentence as soon as the model writes it** (`--include-partial-messages`), not the
  whole text block at its end. So the voice starts after the first sentence: in a check with Sonnet, the first of
  four sentences came 1 s after the start of the turn, and the last one 1 s later. A sentence ends at `.`, `!` or `?`
  with a space after it, so "5.5" stays whole. Limit: the last sentence of a block waits for the end of the block.
- **New words stop the turn of the brain with the interrupt of Claude Code.** The interrupt also drops the messages
  in the queue, so news of the app in that turn is lost.
- **The brain says only "On it." before a tool call, and "(quiet)" after a start or a message to an agent.** Claude
  Code ends each turn with a text after the tool result, and the app speaks each text. So a note before the call and
  a line after it gave two acknowledgements, such as "On it." and then "I'm working on it."
- **The call shows no cost**, because ElevenLabs and Claude count it against the plans of the user.
- **The phone reaches `/brain`, `/dictate` and `/speak` only through `PATHS` of `bridge/relay.ts`.** Else it gets 403.

## Voice plugins

A voice plugin has the brain of the Claude call, and its own program on the computer hears, finds the turns and
speaks. The host: `bridge/voice-plugins.ts`. The format: `plugins/README.md#voice-plugins`. Pipecat is the first one,
in heyyonder/pipecat-yonder.

- **The voice of a call is a plugin slot, and the core keeps only what each call shares:** the microphone, the
  speaker, the echo gate, the sound link through the relay, the call screen, the tools of the screen, the news notes
  and the brain. Pipecat was code of the core, and a second voice (a Grok pipeline, a fully local model, a voice of a
  person) would have been more code there. The contract between the bridge and Pipecat (a WebSocket with PCM16 and
  JSON events) had no part that only Pipecat needs, so it became the interface.
- **A voice plugin is a folder in the plugins of Yonder, with a `voice.json`.** It is the same folder as an agent
  plugin, so one install gives the voice and the skills of the plugin, and the Marketplace (#80) needs no second kind
  of install.
- **Grok, OpenAI and ElevenLabs stay in the app.** The phone talks to their servers with one hop. As a plugin, the sound
  goes from the phone to the relay, to the computer, to the provider and back. Nobody measured that delay yet. Move
  them only when the delay through the relay is known to be small.
- **The Settings Tools list installs Pipecat, with `uv sync` at once.** Before, the first call installed 200 MB and
  answered 503. Now a call starts the program only, and `uv run` syncs a changed lock by itself.
- **Yonder never picks a voice plugin by itself (`voiceProvider`).** The user picks it.
- **The brain model is a choice of the user: Haiku, Sonnet or Opus.** It was always Sonnet. A bigger model makes each
  answer later, and in a call the user waits in silence for it. Sonnet stays the default.
- **The model is a choice of the caller of `/brain`.** The Claude call is built in, so its Brain row is in Settings ›
  Voice. A voice plugin starts the brain itself, with `model` in its first `POST /brain`, so its Brain row is one of its
  own settings (`plugins/README.md#settings`). The app starts no brain for a call of a voice plugin: a plugin with its
  own model then starts none. Limit: a plugin from before this change starts the brain at the first turn, with Sonnet,
  so its first answer comes later.
- **While the bot speaks, a frame of the microphone under 15 % of full scale goes as silence.** Else the echo of the
  bot stops the bot.
- **Pipecat ends a turn only after the VAD stops,** and music or noise can keep the VAD on. So the plugin ends a turn
  that has words when no new word comes for 2 s while the VAD still hears sound. It also streams the sound to
  `/dictate` during the turn: a cloud model such as Deepgram reads a stream at the speed of speech, so a turn sent
  whole at the end gave its text as late as the turn was long.
- **One answer of `GET /voice` carries 10 seconds of sound at most.** So it stays under the 1 MiB of the relay.

## The location and the abilities of the phone

- **The bridge has its own `get_location`**, because the location tool of Claude does not always work.
- **A closed Yonder gives the location only after a tap on a push.** The app has When In Use location, and iOS
  gives no location to an app that a silent push wakes. "Always" location needs a new native app, and App Review
  asks why, so a wake with no tap is not built. With the screen locked, iOS can also refuse the fix.
- **The location is private: one fix on request, with no tracking.** The asks live only in the memory of the
  bridge, and `phone.log` has no coordinates. OpenStreetMap (Nominatim) gets the coordinates for the place name.
- **Android asks only for the approximate location (`ACCESS_COARSE_LOCATION`).** From January 27, 2027, Google Play
  blocks an app that asks for the precise location without a declaration, and one fix on request is not the core
  job of Yonder. The fix on Android is then good to about 1.6 km. The location button of Android 17 can give a
  precise fix later. iOS still gives the precise location.
- **The abilities of the phone (`src/abilities.ts`) exist so that the store app never limits the agents.** Content
  that Yonder did not make never reaches an ability (App Review Guideline 4.7.2). Not tested: `save_photo`, `open`,
  and `photo` with a real camera.
- **The haptics capability is `haptics:allow-impact-feedback`.** The plugin has no `haptics:default` set, and with
  it the phone refuses each tap.
