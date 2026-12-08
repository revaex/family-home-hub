# Houseboard roadmap

## Product direction

A calm, touch-friendly household dashboard for an iPad in the kitchen and phones on the go. Shopping and notes can be shared; device timers remain dependable and visible. A conversational assistant should answer questions and perform clearly explained household actions.

## Current architecture

- `docs/`: static HTML, CSS, and browser JavaScript, served by GitHub Pages or any static server; no build dependency.
- `server/worker.mjs`: authenticated Cloudflare Worker, D1 records, and OpenAI Responses API.
- Browser localStorage: device-only records, layout, timer settings, and household connection.
- D1 optimistic record versions protect against conflicting edits across devices.

## Current milestone status

8 December calendar/music sprint (local implementation): two new configurable apps provide a private Google Calendar connection with agenda/month embeds, family invitation guidance and event/yearly birthday drafts, plus a device music library with Spotify embeds, grouped direct-audio albums/queues and live Radio Browser discovery. Google owns event permissions and storage; Houseboard stores only the device's calendar ID/timezone. Music links and saved stations are device-local. Native Google OAuth sync and Spotify account-library search are follow-ups. No Worker/database upgrade is required. Browser verification has confirmed calendar setup/drafts, a Spotify album track list and actual internet-radio playback continuing across navigation; physical iPad and signed-in private-calendar acceptance remain open.

Configurable foreground hands-free voice is implemented: save a device wake name (default Izzy), explicitly start listening, then say the name and a command and pause to submit. Recognition pauses during dialogs, requests and spoken playback, and stops when the page is hidden. This uses the browser speech service, so physical iPad/Safari acceptance is still required. Screen-locked/background wake-word detection remains outside the browser app's capabilities.

The household iPad reports absent speech recognition across Safari, Chrome, fresh tabs and Home Screen mode. Hands-free operation is a requirement and remains unmet. Stop treating a browser switch as the solution. The next decision is an independent audio/wake engine on the iPad versus a separate voice companion retaining the iPad display; a Siri Shortcut is a low-cost alternative if its activation phrase is acceptable. Native packaging is possible but requires model/OS and microphone/wake-engine proof first. See the cost/benefit and acceptance plan in ASSISTANT_DESIGN.md. Settings diagnostics alone do not supply a missing engine.

Public repository synchronization on 6 December includes the configured Worker D1 database binding. Publishing this configuration does not deploy the Worker or change household data.

Family notes now carry an entered author name and creation timestamp. Text edits preserve attribution; historical metadata is retained where it exists, with missing authors/times explicitly unknown. The frontend, additive D1 author-column migration and updated Worker were released with explicit user authorization on 6 December. Shared creation checks the server's metadata capability to prevent losing attribution on older installations.

Current sprint improvements: stable manual save retries and dialog ownership, preservation of newer drafts during slow requests, searchable shopping/notes, deletion preview/Undo, larger touch targets and responsive record actions. Device-local microphone diagnostics, cancellation of pending assistant questions, timer extension/repeat and common fractional timer durations are implemented. Live speech transcription remains separate from audio capture. A reusable verification command and CI workflow cover assets, syntax and behavior; visual/device acceptance remains open.

The laptop voice recovery update adds immediate microphone cancellation, bounded startup/listening sessions, interim dictation previews and specific browser speech-service errors. Physical laptop microphone transcription remains a device acceptance check; keyboard dictation remains available.

Everyday essentials, conversational action proposals and offline foundations are implemented locally. This includes named concurrent timers, shopping filters/edits/favourites, backup/restore, command discovery, bounded conversation context and recovery from interrupted writes. Browser verification uses an isolated demo; real OpenAI and kitchen-device acceptance remain the next release gate. See `VERIFICATION.md` for evidence and limits.

## Milestones

1. **Everyday essentials:** multiple named timers, shopping editing/filtering, visible storage and connection state, reliable persistence and accessible controls.
2. **Conversational actions:** typed and spoken commands; short conversation context; validated action proposals for shopping, timers, and notes; accurate success feedback after actions execute.
3. **Reliable household use:** sync/offline recovery, data export/import, deliberate sharing diagnostics, and browser/device compatibility testing.
4. **Voice experience:** push-to-talk with explicit listening state, spoken-reply preference, useful fallback when speech recognition is unavailable; evaluate a streaming voice service after the text/action contract is proven.
5. **Household expansion:** recurring routines, chores, reminders, calendar integrations, family profiles, and configurable widgets based on actual household use.

## Boundaries

For future app expansion, investigate [Runtipi's app store](https://runtipi.io/docs/learn/apps-and-app-store) for installing existing hosted services, [Homarr](https://homarr.dev/docs/) for arranging apps/widgets, and [Home Assistant Marketplace](https://www.home-assistant.io/blog/2026/11/04/release-202611) for smart-home integrations/cards. These are separate hosting choices, not drop-in app installers for the current GitHub Pages frontend. A lightweight Houseboard Apps launcher can link existing services without replacing the household-specific features.

No unattended/background microphone, arbitrary assistant code execution, automatic purchases, or client-side OpenAI secrets. Foreground hands-free listening requires an explicit start, exposes a persistent stop control and may use the browser vendor's speech service before the wake name is detected. Real voice/model integration requires configured server credentials. Local mocks are verification tools, not a working hosted integration.
