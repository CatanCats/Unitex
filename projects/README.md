# Front ends copied into Unitex

These are the real projects, copied in as they are upstream. Unitex doesn't rewrite them.

| Area | Project | License | Upstream | How it runs in Unitex |
|---|---|---|---|---|
| Videos | [Materialious](https://github.com/Materialious/Materialious) | AGPL-3.0 | `fc245b1` | Built as static files into `youtube/`. Unitex Helper is its "companion" (`window.materialiousCompanionFetch`, set by `bridge.js`), so it runs YouTube itself with its "YouTube" backend. |
| Music | [Beatbump](https://github.com/giwty/Beatbump) | AGPL-3.0 | `e0090ab` | Needs its own server: see `beatbump/UNITEX-SERVER.md` |
| Translate | [Lingva Translate](https://github.com/TheDavidDelta/lingva-translate) | AGPL-3.0 | see folder | Needs its own server: see `lingva-translate/UNITEX-SERVER.md` |
| AI | [LibreChat](https://github.com/danny-avila/LibreChat) | MIT | see folder | Needs its own server: see `librechat/UNITEX-SERVER.md` |
| Shopping | [PriceBuddy](https://github.com/jez500/pricebuddy) | see its LICENSE | see folder | Needs its own server: see `pricebuddy/UNITEX-SERVER.md` |
| Apps | [Flathub website](https://github.com/flathub-infra/website) | Apache-2.0 | see folder | Needs its own server: see `flathub-website/UNITEX-SERVER.md` |

## Changes made to Materialious

- `materialious/vite.config.ts`: `paths: { base: process.env.BASE_PATH ?? '' }`, so it can be served under `/Unitex/youtube`.

That's the only change. `scripts/build-projects.sh` builds it with Materialious's own settings
(`PUBLIC_DEFAULT_SETTINGS={"backendInUse":"yt"}`) and adds `<script src="/Unitex/bridge.js">` to the built `index.html`.

## Projects that need a server

Each area shows the project from the address you enter for it (Unitex asks the first time you open the area).
Each project's `UNITEX-SERVER.md` has that project's own instructions for running its server.
