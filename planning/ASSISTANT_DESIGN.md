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

Evaluate streaming voice after the text/action contract is stable. Keep push-to-talk as a fallback. Use server-created short-lived sessions, explicit listening/processing/speaking states, interruption handling and the same validated action contract. Never embed an OpenAI API key in a static frontend. Validate on the actual kitchen device before treating alarms or voice as dependable.

References: [OpenAI function calling](https://developers.openai.com/api/docs/guides/function-calling), [Screen Wake Lock API](https://developer.mozilla.org/en-US/docs/Web/API/Screen_Wake_Lock_API).
