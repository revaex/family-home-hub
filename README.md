# Houseboard

An iPad kitchen dashboard with four apps. Each works as a live home-screen widget or a dedicated app view. Layout and named kitchen timers belong to each device. Shopping items and notes can be shared across the household. The project needs a browser and hosting. No Raspberry Pi or always-on computer is required.

## Try it on a computer

Unzip the project. In the folder containing this README run `python -m http.server 8000 --directory docs` (use `python3` if needed). Open http://localhost:8000. No build or package install is needed for the front end.

1. Choose **Layout** to reorder apps or switch between widgets and compact buttons. Tap **Expand** or an app button for its own screen.
2. Name a timer (for example **Pasta**), start it, then start another. Pause, resume, rename or remove each independently. The next running timer stays visible while using other apps in the hub. Deadlines survive refreshing; the original single timer migrates automatically. Safari may suspend background pages: keep the hub open, awake and audible for kitchen alarms. Restoring the page shows expired timers by name. **Settings → Keep the kitchen screen awake** requests a screen wake lock where supported; device battery settings may still release it. **Test sound** lets you check volume.
3. Add a shopping item, edit it, tick it off, and switch between **To buy**, **Purchased**, and **All items**. Write or edit a note. **Device only** means the data is saved in that browser. Connecting a household opens a separate shared list; disconnecting restores the device-only items. Tap ☆ to save an item as a device favourite, then use its quick-add button next time. **Manage favourites** removes shortcuts without changing your list. **Settings** can export/import device-only shopping, notes and favourites without exporting credentials.
4. Tap **Talk to hub** and say “add milk to the shopping list”, “set a five minute timer called Tea”, “pause the Tea timer”, “what is on my shopping list?”, or “note buy coffee beans”. These built-in commands also work without OpenAI. When prompted, allow microphone access. General questions are sent to OpenAI when the household server is connected. Recent conversation, the server's shopping snapshot and this device's timers provide context for follow-up questions. **Commands** provides editable examples without sending them automatically. Chat history stays in page memory and is cleared by **Clear chat**, refresh, or changing households.
5. More flexible requests can produce **Suggested household actions**: review them, then tap **Apply actions** or say “apply actions”. Say “discard actions” to cancel outstanding proposals. Confirmed actions update the actual list/notes/timers. If a batch partially fails, only outstanding actions remain for retry. **Speak replies** controls automatic playback; **Read answer** repeats the last reply. With limited speech recognition support, use keyboard dictation in the question field and press **Send**. **Open ChatGPT** opens the regular ChatGPT service using your own sign-in.
6. Open the dashboard online once to save its app shell for offline use. If the family server becomes unavailable, the last synced household list remains readable with a timestamp; writes are disabled until reconnected. **Retry connection** retries immediately. Local timers still work. This is a read-only cache, not an offline write queue.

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

When upgrading, deploy the updated Worker as well as the frontend to enable conversational action proposals and exact keys containing whitespace/non-ASCII characters. Existing printable ASCII keys and legacy Bearer clients remain supported. No database migration is needed for these changes. A missing `FAMILY_KEY` now reports a configuration error separately from an incorrect key. Never paste your secret into an issue or chat to diagnose this.

For a kitchen test, add milk on the iPad, open the shopping link on the phone with Wi-Fi switched off, and tick milk on mobile data. It should update on the iPad. Then tap **Talk to hub** and ask “What can I use instead of buttermilk?” Check both the displayed answer and speaker volume.

## Project files

- `docs/` contains the home screen, widgets, layout, voice controls, tested core helpers and standalone web app manifest. `sw.js` caches only public app assets, never authenticated API responses.
- `server/worker.mjs` handles household access, shared items and OpenAI questions. `server/assistant.mjs` defines/validates the allowed household action proposals. The OpenAI key stays on the server.
- `server/schema.sql` defines one versioned database row per note or item.
- Run `node --test` from the project root using Node 24 or later. The suite covers access checks, two-client conflicts, idempotent creation retries, simulated assistant proposals, timer parsing/migration, backup/storage validation and offline-cache boundaries.
- `planning/` contains the roadmap, prioritized backlog, implementation notes and verification log. See `planning/VERIFICATION.md` for tested flows and remaining device checks.

## References

[GitHub Pages publishing source](https://docs.github.com/en/pages/getting-started-with-github-pages/configuring-a-publishing-source-for-your-github-pages-site) · [Cloudflare D1 setup](https://developers.cloudflare.com/d1/get-started/) · [Workers secrets](https://developers.cloudflare.com/workers/configuration/secrets/) · [OpenAI API pricing](https://openai.com/api/pricing/) · [Browser speech recognition](https://developer.mozilla.org/en-US/docs/Web/API/SpeechRecognition)
