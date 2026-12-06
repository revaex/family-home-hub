# Implementation backlog

Ordered by household value and dependencies. Update statuses and acceptance evidence as work proceeds.

| Priority | Item | Acceptance criteria | Status |
| --- | --- | --- | --- |
| P0 | Establish baseline and project guidance | Existing tests pass; architecture and boundaries recorded | Done |
| P0 | Meet real kitchen hands-free requirement | Choose route using exact iPad/OS and existing hardware; prove wake, command, reply and actual action with no touch; pass kitchen acceptance before further UI work | Decision plan in ASSISTANT_DESIGN.md: bounded independent-audio experiment, Siri bridge if acceptable, otherwise separate voice companion; no purchase, paid service or native app committed |
| P1 | Configurable hands-free wake name | Save a device name; explicit session start; name plus command auto-submits after pause; no repeat execution or reply feedback; stop on hidden page; retain push-to-talk | Implemented/published; household iPad reports absent speech API. Added capability diagnostics; direct Safari/Siri check pending. An alternative speech engine is required if the API remains absent; current implementation is not accepted on the actual iPad |
| P2 | Publish remaining local configuration | Public repository includes the configured D1 binding; no credentials committed; verification passes | Reviewed and verified on 6 December; included in the user-authorized synchronization commit |
| P1 | Note authors and creation date/time | Entered name required for new notes; server timestamps shared creation; edits preserve metadata; legacy notes not fabricated; backups/cache retain metadata | Released with approval; D1 migration and Worker deployed; 77 tests pass and live note form verified |
| P3 | Reuse pre-built apps | Choose hosted links versus an always-on app server; evaluate Runtipi/Homarr/Home Assistant without rebuilding existing apps | Options researched; no platform installed or selected |
| P1 | Stable manual saves and dialog ownership | Polling never re-enables active mutations; lost Add replies retry without duplicates; old responses cannot replace households or close newer dialogs | Implemented in current sprint; four reproduced failures now covered by passing regression tests |
| P2 | Searchable household lists | Case-insensitive search combines with shopping filters, clear control restores list, counts reflect matches, saved data/assistant context stay unchanged | Implemented; automated app-state coverage passes |
| P2 | Touch and small-screen list polish | Shopping checkboxes have 44px targets; row actions wrap without crowding note/item text; clear empty states and inline edit errors | Implemented; browser visual verification currently limited by Windows browser tooling |
| P1 | Microphone input check | Explicit device-local capture check, input meter, bounded session, selectable diagnostic input, all tracks released on stop/close/hide | Implemented; eight resource-lifecycle tests plus app integration test; physical input remains unverified |
| P2 | Timer extension and repeat | Add one minute without resuming a paused timer; repeat a finished timer at its saved starting duration; legacy timers remain usable | Implemented; reload, expiry, bounds and revision behavior tested |
| P2 | Deletion review and Undo | Preview before deletion; conflicts preserve newer edits; undo restores a copy with a fresh ID and retries safely after lost replies | Implemented; app-state and DOM integration coverage passes |
| P2 | Cancel slow assistant questions | User can cancel waiting and retry without stale answers/proposals overriding newer work; household writes remain uncancellable | Implemented; tests cover late answers and absent AbortController |
| P1 | Laptop voice cancellation and diagnosis | Stop resets immediately without an end event; hung sessions time out; cancelled callbacks cannot submit; capture/service errors explain fallback | Implemented; automated regression coverage; physical laptop transcription still needs acceptance |
| P1 | Multiple named persistent timers | Independent start/pause/resume/remove; reload preserves deadlines; legacy timer migrates; finished timer names visible | Implemented; browser reload and pause verified |
| P1 | Shopping workflow | Edit items; filter remaining/purchased/all; counts stay accurate; version conflicts preserve newer changes | Implemented; browser edit/tick/filter verified |
| P1 | Conversational household actions | Worker returns validated tool proposals; UI explains/applies proposals; shopping/timer/note actions produce real local/shared changes | Implemented; isolated demo verified; live model unverified |
| P1 | Conversation and speech controls | Recent conversational context, transcript, clear conversation, spoken reply toggle, dictation fallback | Implemented; microphone/speaker hardware unverified |
| P1 | Sharing diagnostics | Clear missing-server-key vs wrong-key errors; exact key handling; safe URL validation; reconnect does not replace device-only data | Implemented; Worker tests pass; live server unchanged |
| P2 | Data backup | Export device data and safely import validated backup without importing secrets | Implemented; actual handlers tested; browser file picker stalled |
| P2 | Browser verification and regression coverage | Core parsing/timers, Worker auth/conflicts/actions, mobile layout, reload behavior and errors checked | Current automated coverage and DOM evidence in VERIFICATION.md; visual browser acceptance for the current sprint remains open |
| P2 | Offline resilience | Keep last successful household list available read-only; show status and retry; do not queue uncertain writes | Implemented; browser reload with demo server stopped verified |
| P2 | Local command coverage | Read shopping/timer status; pause/resume named timers; handle ambiguity without acting on the wrong timer | Implemented and tested; includes purchased-item command and comma-separated additions |
| P2 | Kitchen display | Optional screen wake lock, supported-browser fallback, preference persisted | Implemented; hardware/browser permission behavior still needs device check |
| P2 | Shopping favourites | Save/manage device favourites; quick add avoids duplicate needed items; include in backups | Implemented; automated and phone browser checks passed |
| P2 | Retry recovery | Partial batches retain unfinished operations; lost create responses retry without duplicate writes | Implemented; real app/Worker integration test passes |
| P2 | Command discovery | In-app examples fill the question field without sending automatically | Implemented and browser verified |
| P2 | Timer visibility in other views | Next running timer stays visible from shopping/notes; opens full timers view | Implemented and browser verified |
| P2 | Cross-tab household changes | Other tabs adopt sharing changes and discard previous household answers/proposals | Implemented; integration test passes |
| P3 | Verify live installation | Updated frontend and Worker deployed together, real OpenAI question/action and iPad microphone/alarm tested | Requires a separately authorized release and device access |
| P3 | Repeatable CI | Run assets, syntax and behavioral checks on supported platforms for future changes | Passing hosted CI: Node 24/26 on Windows/Linux, Verify Houseboard run 47526011732 |
| P3 | Genuine streaming voice | Secure server session setup and supported browser microphone flow; requires credentials and device validation | Future |
| P3 | Shared household routines | Chores, recurring reminders and calendar connections after core reliability | Future |
