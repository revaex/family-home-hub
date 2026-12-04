# Implementation backlog

Ordered by household value and dependencies. Update statuses and acceptance evidence as work proceeds.

| Priority | Item | Acceptance criteria | Status |
| --- | --- | --- | --- |
| P0 | Establish baseline and project guidance | Existing tests pass; architecture and boundaries recorded | Done |
| P1 | Laptop voice cancellation and diagnosis | Stop resets immediately without an end event; hung sessions time out; cancelled callbacks cannot submit; capture/service errors explain fallback | Implemented; automated regression coverage; physical laptop transcription still needs acceptance |
| P1 | Multiple named persistent timers | Independent start/pause/resume/remove; reload preserves deadlines; legacy timer migrates; finished timer names visible | Implemented; browser reload and pause verified |
| P1 | Shopping workflow | Edit items; filter remaining/purchased/all; counts stay accurate; version conflicts preserve newer changes | Implemented; browser edit/tick/filter verified |
| P1 | Conversational household actions | Worker returns validated tool proposals; UI explains/applies proposals; shopping/timer/note actions produce real local/shared changes | Implemented; isolated demo verified; live model unverified |
| P1 | Conversation and speech controls | Recent conversational context, transcript, clear conversation, spoken reply toggle, dictation fallback | Implemented; microphone/speaker hardware unverified |
| P1 | Sharing diagnostics | Clear missing-server-key vs wrong-key errors; exact key handling; safe URL validation; reconnect does not replace device-only data | Implemented; Worker tests pass; live server unchanged |
| P2 | Data backup | Export device data and safely import validated backup without importing secrets | Implemented; actual handlers tested; browser file picker stalled |
| P2 | Browser verification and regression coverage | Core parsing/timers, Worker auth/conflicts/actions, mobile layout, reload behavior and errors checked | Complete locally: 31 tests, syntax/asset checks and browser flows; see VERIFICATION.md |
| P2 | Offline resilience | Keep last successful household list available read-only; show status and retry; do not queue uncertain writes | Implemented; browser reload with demo server stopped verified |
| P2 | Local command coverage | Read shopping/timer status; pause/resume named timers; handle ambiguity without acting on the wrong timer | Implemented and tested; includes purchased-item command and comma-separated additions |
| P2 | Kitchen display | Optional screen wake lock, supported-browser fallback, preference persisted | Implemented; hardware/browser permission behavior still needs device check |
| P2 | Shopping favourites | Save/manage device favourites; quick add avoids duplicate needed items; include in backups | Implemented; automated and phone browser checks passed |
| P2 | Retry recovery | Partial batches retain unfinished operations; lost create responses retry without duplicate writes | Implemented; real app/Worker integration test passes |
| P2 | Command discovery | In-app examples fill the question field without sending automatically | Implemented and browser verified |
| P2 | Timer visibility in other views | Next running timer stays visible from shopping/notes; opens full timers view | Implemented and browser verified |
| P2 | Cross-tab household changes | Other tabs adopt sharing changes and discard previous household answers/proposals | Implemented; integration test passes |
| P3 | Verify live installation | Updated frontend and Worker deployed together, real OpenAI question/action and iPad microphone/alarm tested | Requires a separately authorized release and device access |
| P3 | Repeatable CI | Run `node --test` on supported platforms for future changes | Future |
| P3 | Genuine streaming voice | Secure server session setup and supported browser microphone flow; requires credentials and device validation | Future |
| P3 | Shared household routines | Chores, recurring reminders and calendar connections after core reliability | Future |
