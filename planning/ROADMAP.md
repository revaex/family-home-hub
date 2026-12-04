# Houseboard roadmap

## Product direction

A calm, touch-friendly household dashboard for an iPad in the kitchen and phones on the go. Shopping and notes can be shared; device timers remain dependable and visible. A conversational assistant should answer questions and perform clearly explained household actions.

## Current architecture

- `docs/`: static HTML, CSS, and browser JavaScript, served by GitHub Pages or any static server; no build dependency.
- `server/worker.mjs`: authenticated Cloudflare Worker, D1 records, and OpenAI Responses API.
- Browser localStorage: device-only records, layout, timer settings, and household connection.
- D1 optimistic record versions protect against conflicting edits across devices.

## Current milestone status

The laptop voice recovery update adds immediate microphone cancellation, bounded startup/listening sessions, interim dictation previews and specific browser speech-service errors. Physical laptop microphone transcription remains a device acceptance check; keyboard dictation remains available.

Everyday essentials, conversational action proposals and offline foundations are implemented locally. This includes named concurrent timers, shopping filters/edits/favourites, backup/restore, command discovery, bounded conversation context and recovery from interrupted writes. Browser verification uses an isolated demo; real OpenAI and kitchen-device acceptance remain the next release gate. See `VERIFICATION.md` for evidence and limits.

## Milestones

1. **Everyday essentials:** multiple named timers, shopping editing/filtering, visible storage and connection state, reliable persistence and accessible controls.
2. **Conversational actions:** typed and spoken commands; short conversation context; validated action proposals for shopping, timers, and notes; accurate success feedback after actions execute.
3. **Reliable household use:** sync/offline recovery, data export/import, deliberate sharing diagnostics, and browser/device compatibility testing.
4. **Voice experience:** push-to-talk with explicit listening state, spoken-reply preference, useful fallback when speech recognition is unavailable; evaluate a streaming voice service after the text/action contract is proven.
5. **Household expansion:** recurring routines, chores, reminders, calendar integrations, family profiles, and configurable widgets based on actual household use.

## Boundaries

No always-listening microphone, arbitrary assistant code execution, automatic purchases, or client-side OpenAI secrets. Real voice/model integration requires configured server credentials. Local mocks are verification tools, not a working hosted integration.
