# Development work log

## 2026-12-08 publish calendar and music changes

- User explicitly requested pushing all local changes to the remote. Re-ran `node scripts/verify.mjs`: 113 tests passed, 22 JavaScript syntax checks and 11 public asset/cache URLs verified. Whitespace checks passed.
- Publishing all calendar/music implementation, regression tests and updated planning/setup instructions to `origin/master`. No Worker deployment or database migration is needed for this frontend change. Google account setup, full Spotify playback, iPad acceptance and the browser backup-file round trip remain as documented acceptance checks.

## 2026-12-08 shared calendar and music sprint

- Invoked 40-minute sprint. Started 17:20:26 Australia/Sydney; implementation cutoff 17:55:26; deadline 18:00:26. Local work and verification only; no release authorization.
- Baseline clean; buildless frontend and versioned Worker/D1 shopping/notes preserved. New calendar/music apps append through the existing layout migration. No household records, credentials or backend schema changed.
- Calendar: validated Calendar ID/embed URL, timezone, explicit private embed loading, agenda/month, family sharing instructions and Google draft links for timed/all-day/multiday/yearly events. Drafts require review and Save in Google; Houseboard does not create a live calendar or send invitations.
- Music: device library, search/type filters, Spotify embeds, secure direct streams/files, Radio Browser station/name/country/genre discovery with bounded mirror fallback and stale-response isolation, saved stations, direct-audio album grouping and sequential queues. Persistent player survives view changes; switching sources releases old playback. No keys or new dependencies.
- Initial verification: existing 96 tests passed. Added controller/helper regressions for link validation, dates/timezones, restoration, escaping, radio failure/races, source cleanup, album queues and cross-tab updates. Layout migration test verifies the new apps do not alter saved records or widget choices.
- Browser uses isolated demo port 8014. A previous port showed a stale v3 offline shell; fresh sandboxed ports timed out. An approved local-only demo server outside the network sandbox supplied current assets. Calendar setup/yearly draft verified without signing in or saving an external event. Radio Browser returned 14 Australian jazz streams; TrustFM reached readyState 3 with advancing playback time and stayed active across home navigation. Saved station survived reload. Spotify album embed displayed its actual track list and Preview availability. No production household data or external account settings changed.
- Acceptance still open: physical iPad speakers/Safari, signed-in private calendar and full Spotify account playback. Calendar creation and invitations must be completed through the user's Google account using the in-app instructions.
- Additional increment: device backup now includes calendar ID/timezone and music links. Restore validates all new data before any record writes, merges new links, preserves existing names/connection and supports old version-1 backups. Actual app import/export tests pass for transfer, conflicts, secret exclusion and all-or-nothing validation failures. Music/calendar forms stop submission propagation into the general app forms handler.
- Responsive browser checks at 390×844: music library/cards, Spotify album player and calendar draft form fit without horizontal overflow; console error log empty. Viewport override reset afterward.
- Player polish: minimisation keeps audio alive, native Media Session play/pause/stop and previous/next handlers are optional with Safari fallbacks, source changes clear old handlers/metadata. Browser verified minimised radio playback advanced to readyState 4. Opening Settings made the player inert with the rest of the shell; Tab from Close wrapped to the first dialog field.
- Final completed code check: `node scripts/verify.mjs` passed **113 tests**, **22 JavaScript syntax checks**, and **11 public asset/cache URLs**. `git diff --check` passed with line-ending notices only. No implementation changes followed that full verification.
- Browser download verification stalled in the tool despite a 10-second event timeout; the call returned after about 21m47s with an expired continuation. This exceeded the 18:00:26 deadline. No file download/restore round trip was confirmed; actual import/export handlers and fixture data passed automated tests. Stopped expanding scope and began handover at 18:02:23 (41m57s elapsed); active demo preview closed and temporary viewport had already been reset. The old failed-preview tab could not be rebound because its error-page URL was blocked by browser policy; it remains unmarked for automatic cleanup.
- Changes remain local and uncommitted; nothing pushed or deployed. README, roadmap and backlog contain setup steps and integration limits. No OAuth tokens, API keys, production records, account calendars or family invitations were changed.

## 2026-12-06 hands-free architecture and cost/benefit decision

- User confirms Safari/Chrome, Home Screen and fresh tabs fail, and hands-free is mandatory. Requested options, cost/benefit and a plan that prioritizes keeping the current iPad and minimizing cost.
- Researched primary Apple, speech-engine and Home Assistant documentation. Recorded comparison and gated plan in ASSISTANT_DESIGN.md: Siri Shortcut if acceptable, independent raw-audio/wake engine, native audio bridge, voice companion with retained iPad screen, dedicated Home Assistant voice and replacement only as a last resort.
- Requested iPad model/OS, spare always-on hardware, Mac access and whether a custom wake phrase is essential. No actual model/version or working native capture has been established. Do not assume new iPad or App Store packaging alone fixes the dependency.
- Recommendation is to keep the existing frontend/backend and prove the voice transport on real hardware first. Prefer a bounded no-purchase experiment; use a spare voice companion if iPad audio/model support is inadequate. Identified required integration for local timers, action proposals, authentication, acknowledgement and idempotency; current /ask is not an action executor for an external speaker.
- Planning/documentation only. No app behavior, device setting, paid account, hardware, subscription or deployment changed; no behavioral test rerun is needed for this plan.

## 2026-12-06 iPad missing speech API report

- User reports the live iPad shows the unsupported hands-free message. This branch is reached when neither browser recognition constructor is available; keyboard dictation is independent. The previously passing simulated tests and rendered UI did not establish actual iPad compatibility.
- Requested the launch context (Home Screen, Safari tab, another browser). WebKit documents Safari speech support and its Siri requirement; historical WebKit reports distinguish standalone/embedded modes, but those reports do not establish behavior for every current iPadOS version. Do not assume the household's launch mode or version from this error alone.
- Added actual capability diagnostics in Settings (launch mode, recognition constructor, microphone capture, secure context). Unsupported Start opens the explanation without starting audio, closing the settings or pretending to be listening. Both standard and prefixed constructors are checked by type. Guidance recommends testing the site directly in Safari with Siri enabled; no native engine can be manufactured when the API is absent.
- All 96 Node tests, JavaScript syntax and public asset/cache checks passed. Three new tests cover iPad desktop-mode detection, standalone contexts both with/without the API, HTTPS and constructor checks, and unsupported Start without microphone capture. App and hands-free cache assets move to v8.
- Local browser inspection confirmed the new capability summary renders in Settings with no console errors; the preview tab/server were closed. No transcription service, audio upload, Worker change, deployment or credential change was introduced. Full iPad hands-free operation remains unresolved until a supported browser context is verified or an alternative speech engine is implemented.

## 2026-12-06 configurable foreground hands-free voice

- User requested a configurable assistant name such as Izzy so the kitchen iPad can accept spoken commands without using keyboard dictation and Send. Added a saved device wake name in Settings and persistent Start/Stop hands-free controls across all dashboard views.
- Explicitly started browser speech sessions ignore speech without the complete name, strip that name before the existing command/ChatGPT path, collect final speech segments and submit once after a 1.4-second pause. A bare wake name opens a bounded 15-second command window across normal browser session endings. Interim text never executes an action. Existing suggested-action review still applies; use “Izzy, apply actions” or “Izzy, discard actions”.
- Recognition pauses for dialogs, command processing and spoken replies, with an explicit stop-playback control. Hidden/pagehide events, household changes and push-to-talk stop the session. Only the name is persisted; reloading or returning to the app requires a fresh Start. Startup failures and repeated immediate endings stop with retry/fallback guidance.
- This is foreground browser speech recognition, not a native or local acoustic wake-word service. Safari uses Siri's speech engine; background/screen-locked activation is not implemented. Settings disclose that ambient audio can reach the browser speech service before the name is detected. No OpenAI key, raw audio storage, Worker change or database migration was added.
- Regression coverage exercises complete-name matching, final/interim and multi-part results, duplicate result delivery, bounded name-only capture, stale callback isolation, cancellation, busy/playback pausing, startup/errors/restart bounds, local command execution, setting persistence and invalid input. Asset verification now tolerates future app version bumps while still detecting stale versions. App/service-worker assets move to v7 and include the new buildless speech module.
- Browser verification used the isolated demo on port 8003: edited and saved Okay Izzy, verified it after reload, inspected home and Settings at 768×1024 with no horizontal overflow and no console errors. Speech events in tests are simulated; no real iPad microphone, Siri, production household or live OpenAI request was used. Temporary preview tab closed and viewport override reset.
- Final verification passed: 93 Node tests, 20 JavaScript syntax checks and 10 public asset/cache URLs. Using the user's earlier explicit authorization to push all local changes, published implementation commit 7338b0b to origin/master. No Worker deployment or production migration was needed.
- GitHub verification run 47623064288 and Pages deployment 47623063812 both succeeded. Live-browser inspection confirmed the published wake-name Settings form and v7 app/hands-free scripts with no console errors. No microphone was activated and no production record was changed during that inspection.

## 2026-12-06 publish all remaining local changes

- User explicitly requested that all local changes be pushed publicly. Confirmed origin is the public revaex/family-home-hub repository, master is synchronized, and there are no other local branches, stashes or untracked source files awaiting publication.
- The sole outstanding source change replaces the placeholder D1 database ID in server/wrangler.jsonc with the configured database binding. Reviewed the diff: it contains no API key, access key or other credential. Credential and tool-state ignore rules remain in place.
- Verification passed: 77 Node tests, syntax checks for 18 JavaScript files and 9 public asset/cache URLs. No frontend or interactive behavior changed. Publishing the configuration does not perform a Worker deployment or database migration.
- Included the binding and planning updates together for the authorized push to origin/master.

## 2026-12-06 note attribution and authorized remote update

- User authorized pushing the sprint changes and requested author names plus creation date/time on family notes. Added an editable per-note name remembered on the device, plus a Settings name form for voice notes. Names are selected display names under the household's shared access key, not authenticated personal accounts.
- Added immutable original note metadata through local writes, shared reads, edits, caches and version-1 backups. Older notes retain known timestamps and show unknown authors/times honestly. New shared creation uses the server's clock; Undo restores a new copy with a fresh creation time.
- Added an additive, tested D1 migration (nullable author column) and capability check so an older Worker cannot silently drop attribution. New database installations include the column in schema.sql; existing databases apply the migration once before Worker deployment. Production migration/deployment is separate from the requested Git push.
- Verification checkpoint: 77 tests passing with syntax and public asset/cache checks. Test coverage includes migration of existing rows, server-stamped dates, immutable author/date on edit, idempotency conflicts across different authors, local/voice/manual creation, metadata backup/reload and older-Worker write gating.
- Researched Runtipi (installable Docker apps), Homarr (dashboard/apps/widgets), and Home Assistant's Marketplace (integrations/cards). No dashboard platform, server or paid service was installed. See ROADMAP.md for primary sources and the hosting distinction.
- Authored-note DOM verification passed real generated inputs, escaped author/date display, metadata-preserving edits, backup output, Settings profile and voice notes. All 402 CSS declaration values validated. Worker dry-run bundling passed, and a read-only production schema check confirmed the author column is absent. Cloudflare CLI authentication is available; migration and deployment await explicit release approval.
- Pushed implementation commit 7b6936c to origin/master, including the previous sprint work. GitHub Pages publication and all four hosted CI jobs succeeded (Node 24/26, Windows/Linux).
- User subsequently explicitly approved the production migration and Worker deployment. Added the nullable author column once and deployed the Worker with existing variables retained. Post-deployment schema verification passed. The live Worker remained reachable with the expected 401 authentication boundary and frontend CORS origin. No production note content was read, created or edited for verification.
- The published v6 Notes page was visually inspected in the supported in-app browser: name field and note form rendered, no horizontal overflow at the observed 1280px viewport, and no console errors. Native Windows browser, physical microphone and live OpenAI checks from the sprint remain separate unverified acceptance items. The pre-existing local Worker binding change remains uncommitted.

## 2026-12-05 60-minute dev-sprint

- Started 23:03:38 Australia/Sydney (12:03:38 UTC), implementation cutoff 23:58:38, handover deadline 00:03:38 on 6 December.
- Focus: bug fixing, UI polish and feature implementation. Baseline: 37 passing Node tests; pre-existing local server/wrangler.jsonc change preserved.
- Initial priorities: prevent duplicate/stale list mutations, improve microphone troubleshooting, and polish accessible household workflows. Local work and verification; no release inferred from this sprint.
- Reproduced four app-state bugs with failing regression tests, then fixed: controls re-enabled during writes by polling, manual retry creating a second ID after a lost acknowledgement, closed connection forms adopting stale results, and old edits closing a newer dialog. Edit failures now remain inline; manual saves retain retry IDs and show receipts.
- Fixed newer shopping/note drafts and next-question drafts being cleared by an earlier delayed request. Added shopping/notes search, explicit no-match states, match counts, 44px checkbox labels and wrapping row actions. Suite at this checkpoint: 45 passed.
- Windows browser verification could not proceed: node-repl failed to initialize kernel assets after retry/reset, and native Firefox access was stopped because URL policy enforcement is unsupported for that browser. No permission settings or user browser data were changed. Current UI changes remain visually unverified.
- Added device-local microphone diagnostics with input selection and level meter. No recording, upload or playback; explicit start, 15-second permission deadline and 30-second capture limit. Tests cover denied/stalled permissions, late grants, suspended audio context, silence, unplugging, cleanup and dialog/page lifecycle. Audio context resumes in the initiating action for Safari compatibility.
- Added +1 minute controls for running/paused timers and repeat-at-saved-duration for finished timers. Existing timers remain compatible and do not acquire guessed durations. Keyboard modal focus now skips disabled/hidden controls, recovers escaped focus and navigation focuses the destination heading. Suite at this checkpoint: 57 passed.
- Added cancellation of pending general assistant questions with late-result isolation; household writes are not presented as cancellable. Added common half/quarter durations and named local timer extension commands. Empty/unavailable/corrupt shopping states are distinguished, and spoken summaries are bounded to 20 items plus an accurate remainder count.
- Replaced native deletion confirmation with an accessible in-app preview. Undo last deletion restores a copy with a fresh ID, retains a stable restore ID across lost responses and clears on household change. Stale delete confirmations preserve newer edits and report the conflict inline.
- Added scripts/verify.mjs (assets, cache versions, syntax and Node tests) plus a read-only Node 24/26 Windows/Linux GitHub Actions workflow. Nothing was pushed to activate hosted CI.
- Temporary dependency-isolated DOM checks exercised the actual generated forms for shopping, notes, timers, deletion/Undo, commands, microphone fallback, backup export/import and settings. Integrated the same DOM with the real Worker handler and memory-only SQLite to verify connection, unapplied proposals, application receipts and device/shared separation. Model replies were mocked; no network/OpenAI call was made in the successful integration.
- A separate localhost TCP probe could not reach the demo listener, including when both processes were started together. Direct handler dispatch was used instead; this is not evidence of working browser-to-server transport. Backup import now captures its file input before awaiting and exits after completing that handler. Speech segments retain word boundaries, and recognition stops when a dialog opens or the view changes.
- Added focus restoration for replacement edit controls and re-rendered timer controls; cancelling a pending question focuses the editable question field. Actual generated markup/event flows passed a DOM simulation including synthetic focus tracking. Native browser/layout behavior remains unverified.
- Complete verification passed on Windows Node 24.23.0 (official temporary runtime, SHA-256 checked) and the installed Node 26.14.0 at the final checkpoint: 72 passing tests, 17 syntax checks and 9 public asset/cache URLs. The CLI also works when launched outside the repository. Hosted/Linux CI remains unverified; no build/runtime dependency was added to the frontend.
- Final stylesheet validation parsed and checked 388 declaration values; button-edge contrast was increased from 2.31:1 to 3.49:1 against the normal dark fill. Temporary workspace verification code was removed, the local demo process was stopped, and the original Worker configuration edit remained untouched. Sprint changes are local and uncommitted.
- Stable handover recorded 2026-12-05 23:58:59 Australia/Sydney, about 55 minutes after starting. Completed scoped increments and available checks; the remaining visual, physical-device and live-service acceptance gates require access unavailable in this session. No additional unverified feature was started to fill the remaining budget.

## 2026-12-05 laptop voice fix and authorized push

- User authorized updating the Git remote and reported a stuck voice button plus no laptop transcription, despite browser permissions and testing two microphone inputs. iPad keyboard dictation worked.
- Found cancellation depended on SpeechRecognition.stop() eventually delivering onend. The UI claimed to be listening before receiving any microphone capture event, and errors did not release the active session.
- Stop now immediately detaches callbacks, clears session timeouts and aborts recognition. Late callbacks cannot affect a newer session or submit a cancelled command. The stop control remains enabled while a session exists.
- Added an eight-second capture startup timeout, a thirty-second listening timeout, interim transcript preview and clear capture, permission, speech-service/network and silence messages. Final speech submits once; typed submissions, hidden pages and page navigation cancel capture.
- Bumped the app asset and service-worker cache version to deliver the updated script. No data schema or Worker changes are required.
- Preserved the pre-existing local server/wrangler.jsonc change outside the voice-fix commit.
- Automated checks and release evidence are recorded in VERIFICATION.md. Real laptop microphone/service behavior cannot be confirmed from simulated speech events.
- Pushed the existing dashboard commit and voice fix 72afae4 to origin/master with user authorization. GitHub Pages deployment succeeded; live-browser cancellation returned immediately to “Talk to hub” with “Microphone stopped.” No console errors were reported. The local demo process and verification tab were closed afterward.

## 2026-12-04 autonomous session

- Started 21:18 Australia/Sydney (10:18 UTC); implementation cutoff 22:13, handover target 22:18.
- Selected workspace was empty. Retrieved existing `revaex/family-home-hub` repository into this folder; no existing local files were replaced.
- Identified Houseboard: static frontend plus Cloudflare Worker/D1 backend. Existing capabilities include basic voice commands, shopping/notes, layout controls and a single timer.
- Prior context reported household access-key failures. Credentials and deployed state have not been inspected or changed.
- All work is local. No deployment, push, purchase, or secret changes are authorized.

### Implemented by 21:33

- Multiple named timers, deadline persistence and migration from the original single timer.
- Shopping edits, remaining/purchased/all filters and accurate counts.
- Short in-memory assistant conversation, speech toggle, validated action proposals, and application through normal record/timer operations.
- Worker tool definitions for shopping additions/completion, note creation and timer creation. Shopping context comes from D1, not caller-provided records. Proposals perform no server writes.
- Exact access-key handling (legacy Bearer support retained), explicit missing-secret error, URL validation and show-key control.
- Device-only JSON backup/import with schema validation and no secret export.
- Isolated local demo server, using memory-only SQLite and simulated model responses; never calls OpenAI.

### Verification so far

- Baseline test passed before implementation.
- 10 Node tests pass: Worker access/version conflicts, action validation, authoritative context, invalid model output, exact keys, durations, migrations and backup validation.
- Browser: added/edited/ticked/filtered shopping; started two timers and reloaded with one paused and one running; local command created named timer.
- Browser demo: proposals did not mutate data before Apply; applying created two shopping items, one note and one timer; completion updated the list; invalid action produced an error and no mutation.
- Phone viewport: no horizontal overflow observed. Browser console had no errors during these flows.
- Restricted preview could not be reached; a local-only preview outside the network sandbox worked. Live app and Cloudflare configuration remain unchanged.

### Further implementation by 22:00

- Read-only cached household records, last-sync timestamps, retry control and a public-app-shell service worker. Authenticated/API requests are never cached by the service worker.
- Browser outage experiment: stopped the demo server, reloaded successfully, read cached shopping by command and started a local timer that visibly expired during the outage.
- Local pause/resume/cancel/status commands, comma-separated shopping additions, exact-name purchased commands and explicit voice confirmation/discard of pending proposals.
- Timer renaming and revision checks prevent stale assistant controls from acting on a changed timer.
- Screen wake-lock setting with support detection, release handling and visibility recovery. Actual kitchen device remains untested.
- Stable creation IDs and idempotent Worker creation prevent duplicate records when an acknowledgement is lost. Partial action batches keep outstanding operations for retry in the same page session.
- Storage failures retain page-local changes with a warning. Invalid saved device records are preserved and writes disabled rather than overwritten.
- Shopping favourites, quick-add duplicate prevention, management and backup support. Phone browser check passed with no horizontal overflow or console errors.
- In-app command examples, stronger response validation, incomplete-response rejection and suppression of repeated timer-alert text updates.
- Automated browser file chooser stalled; no import was confirmed through that UI. Actual import/export event handlers are tested with fixture data, including merge behavior and secret exclusion.
- 27 automated tests passing at this checkpoint, including real app state against the Worker and SQLite with a simulated lost response.

### Final verification and handover

- Final suite: **31 passed, zero failed**, including backup files larger than the original 5 MB import threshold and cross-tab household changes during an in-flight assistant answer.
- JavaScript syntax checks passed for the app, core helpers, service worker, Worker, assistant module and local demo server.
- HTML asset references and manifest targets were checked against files on disk. No missing application assets were found.
- `git diff --check` found no whitespace errors. Git reported only line-ending normalization notices.
- Repeated the latest end-to-end demo after validation/retry changes: proposed actions remained unapplied until the confirmation phrase; then shopping records, a note and a named timer appeared with a completed receipt.
- Command discovery was browser-verified: selecting an example fills the question field without submitting it.
- Preview servers were stopped and the temporary test preview closed. All source changes remain local and uncommitted; HEAD remains the retrieved baseline commit.
- Remaining acceptance work: actual OpenAI response quality, the existing deployment's database binding/configuration, iPad microphone/speech/alarm/wake-lock behavior and a real file-picker backup round trip. No live credentials or production household data were used.
- See `VERIFICATION.md` for the requirement audit and `BACKLOG.md` for next priorities.
- Timed session closed at 22:19:07 Australia/Sydney after the requested hour, with the final minutes reserved for verification and handover.
