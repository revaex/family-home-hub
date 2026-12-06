# Conversational household assistant

## Implemented flow

1. The browser recognises an explicit built-in command locally when possible. Shopping/note commands use the selected storage mode; timers always belong to the device.
2. Other questions go to authenticated `POST /ask` with `{question, history, context: {timers}}`.
3. The Worker validates bounded history/timer context and loads up to 100 shopping records from D1. Caller-supplied shopping records are ignored.
4. The OpenAI Responses API receives short kitchen-assistant instructions, untrusted household data, recent messages and the current question, with `store: false`.
5. Allowed function calls are normalised to a small action contract. Unknown actions, invalid durations, oversized content and unknown record IDs are rejected before returning any proposals.
6. The browser previews proposals. A button or the explicit phrase “apply actions” executes them through ordinary local/shared mutations. “Discard actions” cancels outstanding proposals.
7. Results enter the transcript only after execution. Partial failures retain outstanding operations and stable creation IDs for retry; confirmed operations are removed from the batch.

## Action contract

| Action | Fields | Execution boundary |
| --- | --- | --- |
| `add_shopping_items` | `items` (1–20 strings, each 1–160 characters) | Current shopping storage, stable record IDs |
| `create_note` | `text` (1–5000 characters) | Current note storage, stable record ID |
| `start_timer` | `label`, integer `duration_seconds` (1–86400) | This device only |
| `complete_shopping_item` | Existing shopping `id`, server `version` | Version checked on both browser and D1 mutation |
| `control_timer` | Device timer `id`, `operation`, `expected_revision` | Pause/resume/cancel only if the timer has not changed |

The Worker does not execute model tools or mutate data during `/ask`. It returns proposals. It never exposes secrets to the browser, requests arbitrary URLs from model output, or executes generated code.

## Data and privacy

- Chat is held in page memory, limited to 12 displayed messages and a bounded recent history per request.
- Clear chat, refresh and switching households clear the conversation. Chat is not included in backups.
- Shopping data and timer context are sent for general assistant questions; stored notes are not sent as context. Explicitly typed/dictated note text is part of the message history.
- Household lists are cached in browser storage for offline reading, scoped to the saved connection identifier. They are excluded from device-only backups.
- Service-worker caches contain a fixed allowlist of public app assets. API routes and authenticated requests are excluded.
- Built-in voice recognition uses browser/device speech support; it may involve the device vendor's service. Push-to-talk remains available. An explicitly started foreground hands-free session recognizes a saved device wake name (default Izzy), then submits only the following command through the existing command/proposal path after a pause. Ambient speech can reach the browser's recognition service before name detection; this is not a local acoustic wake-word detector. Sessions pause for dialogs, processing and spoken replies, stop on hiding/reload or household changes, and never start from a saved preference. Safari/iPad requires physical acceptance testing and Siri-enabled speech service availability.

## Verification boundaries

Worker tests and the isolated demo use simulated model responses, not paid API calls. Browser checks prove proposal application updates real demo records and device timers. They do not establish live model behavior, the deployed Worker's configuration, physical microphone recognition, or audible playback on an iPad.

## Next voice milestone

### 2026-12-06 decision plan: keep the iPad, replace the voice dependency

Hands-free operation is a core requirement. The user confirms failure in Safari and Chrome, fresh browser tabs and Home Screen mode. Repeating browser setup is not the implementation plan. The exact iPad model and OS are still unknown; an absent SpeechRecognition API does not establish that raw microphone capture or native audio is impossible.

Separate three components: acoustic wake-word detection, command transcription/end-of-speech detection, and authenticated Houseboard action execution. Prefer local wake detection with only the subsequent command sent for transcription. Keep current frontend, D1 records, Worker secrets and validated proposal contract wherever possible. No replacement hardware or new subscription has been selected.

| Option | Keep iPad | Benefits | Costs and limits | Decision |
| --- | --- | --- | --- | --- |
| Siri Shortcut bridge | Yes | No new hardware; OS handles hands-free activation; can dictate a request and call an API | Requires working voice-triggered Siri and compatible Shortcuts; fixed Siri activation rather than arbitrary Izzy; follow-up/lockscreen behavior needs device proof; proposals/local timers need a bridge | Cheapest first experiment if Hey Siri is acceptable |
| Browser raw audio plus independent wake/transcription | Yes, as microphone and screen | Bypasses missing browser SpeechRecognition; no App Store membership; can retain current UI | Must prove getUserMedia, audio processing/model runtime and playback on this iPad; foreground only; third-party model/license compatibility; development effort | One short feasibility experiment, not another promised browser fix |
| Native iPad app or hybrid with genuine native audio bridge | Potentially, subject to model/OS | Native audio and local wake engine bypass browser API; web UI and backend can be reused | Mac/Xcode access; OS/CPU/library compatibility; Apple distribution cost/maintenance; no guaranteed systemwide/locked wake access; wrapper alone does not fix speech | Only after native microphone and wake-engine demo succeeds on exact iPad |
| Separate voice companion plus iPad dashboard | Yes, as screen | Removes iPad voice dependency; can reuse spare PC/phone; independent microphone/speaker and alarms; easier custom wake on desktop/Linux | Another powered device, integration and room microphone quality; a dedicated unit may require a separate host | Preferred robust fallback, especially if spare hardware exists |
| Home Assistant voice hardware plus existing Houseboard | Yes, as screen | Existing voice pipeline/hardware; local processing options; useful for later household integrations | Home Assistant host required; custom Izzy not guaranteed on stock satellite; Houseboard integration still required | Evaluate if no spare hardware or wider home automation is desired |
| Replace tablet | No, or reuse old iPad elsewhere | Modern microphone/runtime options | Highest avoidable upfront spend; newer iPad still subject to browser/background restrictions | Last resort after real-device proof, never buy based on assumptions |

Proposed sequence (budgets are experiment limits, not delivery promises):

1. Identify exact iPad model/OS, whether native Hey Siri works, spare always-on hardware and Mac availability. Decide whether one initial Start tap is acceptable and whether listening must work while screen-locked. Ask whether a custom wake name is essential.
2. If Siri activation is acceptable, prove a shortcut that hears a sentence and reads an answer with no screen interaction. Use a dedicated, bounded authenticated bridge rather than broadening the existing browser CORS allowlist. Existing /ask only proposes actions; it does not execute them.
3. If custom Izzy is required, cap the initial iPad raw-audio experiment at a few hours: capture audio, verify sustained foreground capture, execute an independent wake detector, detect end of speech, and play a reply before resuming capture. If a local model is incompatible but an existing LAN host is available, stream to that host for local wake detection; disclose that ambient audio crosses the LAN. Avoid paid continuous cloud transcription for wake-name discovery.
4. If the experiment fails, build a voice companion on already-owned hardware first. Use a proven wake phrase for the transport proof, then validate Izzy or Hey Izzy explicitly before acceptance. A two-word phrase may be easier to distinguish; exact performance is an empirical device/room check.
5. Add one shared command bridge: validated actions, explicit spoken confirmation of proposals, idempotent command IDs, honest completion receipts, household-scoped device authentication, expiry and acknowledgement for device-addressed commands. Shopping/notes can use shared D1 records. Timers currently live only in browser storage: either deliver/acknowledge timer operations to the awake iPad or deliberately move timer/alarm ownership to the voice companion. Never claim an iPad timer exists just because a server accepted text.
6. Run a real kitchen acceptance test before polishing or choosing packaging: at least 20 commands from normal working distance, different household voices and background noise, no duplicate writes, reply playback does not self-trigger, long idle listening, network interruption and restart recovery. Suggested target: at least 19/20 intended activations, no accidental data changes, a full idle afternoon with false activations logged, and visible/audio acknowledgement after actual execution. Screen-locked behavior is a separate acceptance gate if required.
7. Consider App Store distribution only after device proof. Build a small native shell with native audio/wake detection and a narrow bridge to the existing interface. Native Apple transcription is a command transcriber, not an unlimited wake detector; device-local recognition support varies. Reconnect shared data and migrate device-only records/timers deliberately because native storage is separate from Safari.

Cost controls: use existing hardware first; keep wake detection local where feasible; invoke cloud transcription only for short commands; run deterministic shopping/timer actions without an LLM where possible; compare electricity/maintenance and development effort alongside purchase price. Do not assume current third-party wake SDKs are free for personal use. Porcupine's current iOS quickstart lists iOS 16+, and its current general FAQ does not offer a personal/noncommercial plan. sherpa-onnx is another candidate with iOS/WebAssembly support and open-vocabulary keyword spotting, but actual old-iPad compatibility/performance needs proof. Included openWakeWord model licenses differ from its code license.

App Store membership is US$99/year or local pricing. Free personal-team device builds expire after seven days and need rebuilding, so they are suitable for a prototype rather than a household appliance. A Mac or paid build infrastructure is also needed. App Store approval and unrestricted background/locked-screen listening cannot be promised. The current project does not need to be rewritten around Home Assistant or a new database to add a separate voice input.

Primary references checked 6 December 2026: [Apple Shortcuts voice activation](https://support.apple.com/guide/shortcuts/run-shortcuts-with-siri-apd07c25bb38/ios), [Shortcuts API requests](https://support.apple.com/guide/shortcuts/apd58d46713f/ios), [Apple Developer membership](https://developer.apple.com/help/account/membership/program-enrollment/), [free development provisioning](https://developer.apple.com/help/account/basics/about-your-developer-account), [App Review guidelines](https://developer.apple.com/app-store/review/guidelines/), [native speech recognition](https://developer.apple.com/documentation/speech/sfspeechrecognizer), [sherpa keyword spotting](https://k2-fsa.github.io/sherpa/onnx/kws/index.html), [sherpa platforms](https://github.com/k2-fsa/sherpa-onnx), [Porcupine Web](https://picovoice.ai/docs/quick-start/porcupine-web/), [Porcupine iOS](https://picovoice.ai/quick-start/wake-word-ios/), [Picovoice licensing FAQ](https://picovoice.ai/docs/faq/general/), [Home Assistant wake words](https://www.home-assistant.io/voice_control/install_wake_word_add_on/), [Voice hardware](https://www.home-assistant.io/voice-pe/), [openWakeWord licensing and platform notes](https://github.com/dscripka/openWakeWord).

Evaluate streaming voice after the text/action contract is stable. Keep push-to-talk as a fallback. Use server-created short-lived sessions, explicit listening/processing/speaking states, interruption handling and the same validated action contract. Never embed an OpenAI API key in a static frontend. Validate on the actual kitchen device before treating alarms or voice as dependable.

References: [OpenAI function calling](https://developers.openai.com/api/docs/guides/function-calling), [Screen Wake Lock API](https://developer.mozilla.org/en-US/docs/Web/API/Screen_Wake_Lock_API).
