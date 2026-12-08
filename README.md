# Houseboard

An iPad kitchen dashboard with six apps. Each works as a live home-screen widget or a dedicated app view. Layout and named kitchen timers belong to each device. Shopping items and notes can be shared across the household. Family calendar connects to Google Calendar; music combines saved Spotify links, audio albums and internet radio. The project needs a browser and hosting. No Raspberry Pi or always-on computer is required.

## Try it on a computer

For hands-free voice, open **Settings → Wake name**, save a name such as **Izzy**, then tap **Start hands-free** once and allow microphone access. Say **“Izzy, add milk to the shopping list”**, then pause to send automatically. You can also say the name, pause, then give the command within 15 seconds. No keyboard or Send button is needed. For suggested actions, say **“Izzy, apply actions”** after reviewing the proposal. **Stop hands-free** ends listening; **Stop spoken reply** interrupts playback.

Keep Houseboard visible and the iPad awake. Start listening again after switching apps or reloading. Dialogs, requests and spoken replies pause recognition. Safari needs Siri enabled and a working speech service; physical iPad acceptance is still pending. The browser may process ambient audio before the wake name is detected; Houseboard submits only the command after the name to its assistant. This is foreground speech recognition, with **Talk to hub** and typing retained as fallbacks.

If hands-free reports unavailable, check the capability summary under **Settings → Hands-free voice**. Try the HTTPS site directly in a **Safari tab**, with Siri enabled, rather than a Home Screen shortcut or an embedded browser. Some browser contexts do not expose the speech-recognition API even when microphone capture and keyboard dictation work. If the API remains unavailable, this implementation cannot provide hands-free commands there; it requires a different speech engine. Opening the site in another browser context may use separate device-local settings/data; reconnect household sharing there if needed.

Unzip the project. In the folder containing this README run `python -m http.server 8000 --directory docs` (use `python3` if needed). Open http://localhost:8000. No build or package install is needed for the front end.

1. Choose **Layout** to reorder apps or switch between widgets and compact buttons. Tap **Expand** or an app button for its own screen.
2. Name a timer (for example **Pasta**), start it, then start another. Pause, resume, rename or remove each independently. Use **+1 min** to extend a running or paused timer. Finished timers created with the updated app offer **Repeat** at the displayed starting duration; extending a timer does not change that repeat duration. The next running timer stays visible while using other apps in the hub. Deadlines survive refreshing; the original single timer migrates automatically. Safari may suspend background pages: keep the hub open, awake and audible for kitchen alarms. Restoring the page shows expired timers by name. **Settings → Keep the kitchen screen awake** requests a screen wake lock where supported; device battery settings may still release it. **Test sound** lets you check volume.
3. Add a shopping item, edit it, tick it off, and switch between **To buy**, **Purchased**, and **All items**. Write or edit a note. Search either list with **Find an item** or **Find a note**; shopping search combines with the purchased filter. **Delete** shows a preview first, and **Undo deletion** restores a copy of the last deleted record while this page stays open. Undo is cleared when the household changes or another deletion replaces it. **Device only** means the data is saved in that browser. Connecting a household opens a separate shared list; disconnecting restores the device-only items. Tap ☆ to save an item as a device favourite, then use its quick-add button next time. **Manage favourites** removes shortcuts without changing your list. **Settings** can export/import device-only shopping, notes and favourites without exporting credentials.
4. Tap **Talk to hub** and say “add milk to the shopping list”, “set a five minute timer called Tea”, “pause the Tea timer”, “what is on my shopping list?”, “add one minute to the Tea timer”, or “note buy coffee beans”. Durations such as “half an hour” and “one and a half hours” also work. These built-in commands also work without OpenAI. When prompted, allow microphone access. General questions are sent to OpenAI when the household server is connected. Recent conversation, the server's shopping snapshot and this device's timers provide context for follow-up questions. **Commands** provides editable examples without sending them automatically. Chat history stays in page memory and is cleared by **Clear chat**, refresh, or changing households.
5. More flexible requests can produce **Suggested household actions**: review them, then tap **Apply actions** or say “apply actions”. Say “discard actions” to cancel outstanding proposals. Confirmed actions update the actual list/notes/timers. If a batch partially fails, only outstanding actions remain for retry. **Cancel question** stops waiting for a pending ChatGPT answer and keeps the question available to edit or retry. Late answers are ignored; this control does not cancel household writes. **Speak replies** controls automatic playback; **Read answer** repeats the last reply. With limited speech recognition support, use keyboard dictation in the question field and press **Send**. **Open ChatGPT** opens the regular ChatGPT service using your own sign-in.
6. Open the dashboard online once to save its app shell for offline use. If the family server becomes unavailable, the last synced household list remains readable with a timestamp; writes are disabled until reconnected. **Retry connection** retries immediately. Local timers still work. This is a read-only cache, not an offline write queue.

## Shared family calendar

Open **Family calendar → Set up your family calendar**. On a computer, create a calendar in Google Calendar, then use its **Settings and sharing → Shared with → Add people and groups** to invite family. Give viewers **See event details** and choose an editing permission for people who should add events. Each person accepts Google's invitation. Keep the calendar private. See [Google's sharing guide](https://support.google.com/calendar/answer/37082?hl=en).

Copy **Integrate calendar → Calendar ID** into Houseboard and save a timezone. Repeat on each device; this setting is separate from household shopping/notes sharing. **Show calendar** loads Google's agenda; **Month view** changes the view. A private embed requires an invited Google account and may be blocked by cookie policies. **Open Google Calendar** is the fallback. Houseboard never asks for Google credentials or a secret iCal URL. [Google's embed documentation](https://support.google.com/calendar/answer/41207?hl=en) describes visibility requirements.

**Add an event or birthday** prepares a draft with dates, optional times/location/details, and yearly recurrence for birthdays or anniversaries. Follow **Open draft in Google Calendar**, check the destination calendar and timezone, then press **Save** in Google. Viewers cannot save into the family calendar without editing permission. Google controls reminders, invitations, editing and event storage. Creating a draft in Houseboard does not save an event, and Houseboard's assistant cannot read or change Google events.

## Music and internet radio

Open **Music & radio**. Search Radio Browser by station name and country, or choose a genre such as Jazz or Chill. **Play** starts a stream and **Save** adds it to this device's library. This provides internet streams of FM/digital stations and genre radio; it does not receive broadcast FM or DAB signals. Radio Browser is a [free, open-source directory](https://api.radio-browser.info/) whose community stations may go offline or be region restricted. Only HTTPS streams are accepted. Some AAC/HLS formats depend on browser support; try another stream if playback fails.

Under **Add music or a station**, paste a Spotify track, album or playlist link from **Share → Copy link**, give it a name and save it. Selecting it loads the official Spotify player, with album/playlist song lists. Spotify controls sign-in and playback availability; previews may be offered instead of full songs. **Browse Spotify** opens Spotify's search. Houseboard does not yet search a signed-in Spotify library. See [Spotify embeds](https://developer.spotify.com/documentation/embeds).

You can also add a direct HTTPS audio file/stream you have permission to play. Enter an artist and album for audio tracks to group them under **Albums**; **Browse songs** opens their songs. Playing an audio album or song queues the visible audio tracks, with Previous/Next controls and automatic advance. The device player persists when moving between Houseboard apps; **Minimise** keeps it playing. Native audio exposes system media controls where supported. Switching source or **Stop & close** releases playback; reloading does not autoplay. Spotify uses its own controls/queue. A station website or M3U/PLS playlist is not a direct audio stream.

Music links and calendar configuration are saved in this browser, with cross-tab updates. **Settings → Device backup** includes them alongside shopping, notes and shopping favourites. Restore merges new music links and retains existing entries and any calendar connection; older backups remain compatible. Audio files and Google events are not included. Keep backups private because they contain your source URLs. Radio searches contact Radio Browser; playing audio contacts the selected provider; Google/Spotify embeds load only when requested. The offline app shell includes these screens, but remote calendars and audio require internet. Background/screen-locked playback and physical iPad/Safari still need device acceptance.

## Family note authors and dates

Enter **Your name** when adding a family note. It is remembered on this device and can also be changed in **Settings → Your name** for voice-created notes. On a shared kitchen device, choose the person writing the note. This is a chosen display name, not a separate login.

Notes display their original author and creation date/time in the viewing device's timezone. Editing the text keeps that metadata unchanged. Backups and cached lists retain it. Older notes show their existing server timestamp where available; missing names/times are labelled as unrecorded. Undo restores a copy with a fresh creation time.

For an existing D1 database that does not yet have an `author` column, apply the migration **once**, from `server/`, before deploying the updated Worker:

```text
npx wrangler@4 d1 execute houseboard --remote --file=migrations/0001_note_authors.sql
npx wrangler@4 deploy
```

Fresh installations use the updated `schema.sql` and should not also apply that migration. It adds a nullable column and preserves existing rows/timestamps. The updated frontend checks the server's metadata capability before creating shared notes, so an older Worker cannot silently drop their author. Until the Worker/database upgrade is activated, existing shared notes remain readable and editable, but new shared notes report that the server update is needed. Device-only notes work immediately.

## Microphone troubleshooting

**Talk to hub** uses the browser's speech recognition service. Tap it again to cancel; capture also stops when you change views, open a dialog, hide the page or navigate away. Startup and listening timeouts prevent an indefinitely stuck control. Browser or operating-system dictation remains a separate path: dictate into the question field, then press **Send**.

Open **Ask ChatGPT → Check microphone**, choose an input and press **Start check**. This requests microphone permission and measures input activity locally, without recording, playback or upload. The captured input name is shown when the browser provides it. The check stops automatically after 30 seconds and releases its tracks when stopped or closed. Input selection applies to this check; Talk to hub uses the browser's own speech input. If the meter detects activity but speech recognition still fails, its speech service may be unavailable even though capture permission is allowed. Actual speech and hardware behavior still needs testing on the target device.

## Development checks

With Node 24 or later, run:

```text
node scripts/verify.mjs
```

This checks public asset paths under a GitHub Pages subdirectory, matches HTML asset versions with the service-worker cache, checks JavaScript syntax and runs `node --test`. No build step or package installation is required. A GitHub Actions workflow runs the same command on Node 24/26 and Windows/Linux after the workflow is pushed; it performs no deployment and uses no project secrets. Hosted execution of the new workflow has not yet been verified.

## Isolated local assistant demo

With Node 24 or later, run `node scripts/dev-server.mjs` and open http://127.0.0.1:8002. Connect Sharing to that same URL using the **test-only** key `demo-only`. Ask “demo actions” to simulate shopping, timer and note proposals, “demo complete” to simulate a purchased item, or “demo invalid” to test rejection. This server uses an in-memory database and simulated assistant responses. It never calls OpenAI, uses production credentials, or changes the live household. Restarting it clears its shared demo records. Do not use the demo key for a real deployment.

## Publish the front end on GitHub Pages

1. Use a repository dedicated to the family hub. Upload the contents of this project at the repository root so that GitHub shows `docs/index.html`, `server/` and this README.
2. In **Settings → Pages → Build and deployment**, choose **Deploy from a branch**, choose your branch (usually **main**) and **/docs**. Save. GitHub shows the site address after deployment. All assets use relative paths, including when the repository is served under a subdirectory.
3. On the iPad, open that address in Safari and choose **Share → Add to Home Screen**. Enable **Open as Web App** if offered. Launch it from that icon for the standalone display. Configure household access inside the installed app. Layout preferences and household access are saved in the browser or installed app where you set them.
4. Each app has a direct link. Open Shopping list using **Expand**, then copy the address ending in `#shopping` for Mum's phone. The household access key is entered separately on each device.

## Turn on shared notes and shopping

GitHub Pages serves the interface. A Cloudflare Worker checks a household access key and stores individual notes and shopping items in D1. The iPad and phone use the same HTTPS Worker even when one is on mobile data. Keep the household key in a password manager and enter it only on trusted devices. Everyone with the key has the same read and edit permissions. Private notes and shopping items are never committed to the GitHub repository.

You need a Cloudflare account and a computer with a current Node.js LTS and npm for the one-time setup. Run the following in the **server** folder:

1. Run `npx wrangler@4 login` and sign in to your Cloudflare account.
2. Run `npx wrangler@4 d1 create houseboard`. Copy the database ID into `wrangler.jsonc` in place of `REPLACE_WITH_YOUR_D1_DATABASE_ID`. Keep the binding named `DB`. The allowed browser origin defaults to `https://revaex.github.io`. Change it if your Pages hostname differs; use the origin only, without repository path or trailing slash. For local front-end testing use a separate development config with your localhost origin.
3. Run `npx wrangler@4 d1 execute houseboard --remote --file=schema.sql` to create the records table.
4. Run `npx wrangler@4 secret put FAMILY_KEY` and enter a long random value generated by your password manager (32 random bytes recommended). If Wrangler offers to create the Worker, use the worker name from the config. Keep this secret outside GitHub. Rotating it signs the household devices out on their next request.
5. To enable general questions inside the hub, run `npx wrangler@4 secret put OPENAI_API_KEY`. Enter a key from your OpenAI API project. API use is billed separately from ChatGPT Plus. The default model is set in the Worker configuration. You can leave this secret unset and use all shared lists, notes and built-in commands. No microphone recording is sent to this Worker; general questions send the recognised or typed text to OpenAI. Browser dictation may use the device vendor's speech service.
6. Run `npx wrangler@4 deploy`. Copy the HTTPS Worker origin it returns. Paste this into `docs/config.js` as `window.HUB_API` and commit that change, or enter it directly on each device. This URL is public. Never put either secret in that file.
7. On each device tap **Device only**, enter the same Worker URL and family key, and select **Connect**. Look for **Family connected**. The shared lists refresh about every six seconds while visible, and when the app returns to the foreground. Changing household sharing in one tab updates other open tabs and clears their previous household conversation. Writes require internet. A failed update displays an error. An outdated note edit or shopping tick is rejected so a newer change is preserved.

When upgrading, deploy the updated Worker as well as the frontend to enable conversational action proposals and exact keys containing whitespace/non-ASCII characters. Existing printable ASCII keys and legacy Bearer clients remain supported. The earlier action/key changes need no database migration; note authors require the one-time migration described above for existing databases. A missing `FAMILY_KEY` now reports a configuration error separately from an incorrect key. Never paste your secret into an issue or chat to diagnose this.

For a kitchen test, add milk on the iPad, open the shopping link on the phone with Wi-Fi switched off, and tick milk on mobile data. It should update on the iPad. Then tap **Talk to hub** and ask “What can I use instead of buttermilk?” Check both the displayed answer and speaker volume.

## Project files

- `docs/` contains the home screen, widgets, layout, voice controls, a bounded local microphone meter, tested core helpers and standalone web app manifest. `sw.js` caches only public app assets, never authenticated API responses.
- `server/worker.mjs` handles household access, shared items and OpenAI questions. `server/assistant.mjs` defines/validates the allowed household action proposals. The OpenAI key stays on the server.
- `server/schema.sql` defines one versioned database row per note or item.
- Run `node scripts/verify.mjs` for the complete check, or `node --test` for behavioral tests, using Node 24 or later. The suite covers access checks, two-client conflicts, idempotent creation retries, simulated assistant proposals, timer parsing/migration, backup/storage validation and offline-cache boundaries.
- `planning/` contains the roadmap, prioritized backlog, implementation notes and verification log. See `planning/VERIFICATION.md` for tested flows and remaining device checks.

## References

[GitHub Pages publishing source](https://docs.github.com/en/pages/getting-started-with-github-pages/configuring-a-publishing-source-for-your-github-pages-site) · [Cloudflare D1 setup](https://developers.cloudflare.com/d1/get-started/) · [Workers secrets](https://developers.cloudflare.com/workers/configuration/secrets/) · [OpenAI API pricing](https://openai.com/api/pricing/) · [Browser speech recognition](https://developer.mozilla.org/en-US/docs/Web/API/SpeechRecognition)
