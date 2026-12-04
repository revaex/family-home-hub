# Houseboard development

This repository is Family Home Hub / Houseboard, a buildless browser app with a Cloudflare Worker backend. It is independent of other projects.

- Serve `docs/` for the frontend; keep relative asset URLs compatible with GitHub Pages subdirectories.
- Preserve touch accessibility, keyboard navigation, responsive layouts, and Safari fallbacks.
- Household shopping and notes use versioned D1 records; timers and layout are device-local.
- Keep API keys on the Worker. Never print, commit, or place credentials in frontend files.
- Keep existing local browser data compatible through migrations.
- Run `node --test` and JavaScript syntax checks after behavioral changes. Use browser verification for interactive UI changes when available.
- Do not deploy or push without explicit authorization. Local changes and verification are authorized for this session.
- Maintain `planning/ROADMAP.md`, `planning/BACKLOG.md`, and `planning/WORK_LOG.md` as work proceeds.
