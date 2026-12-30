# Front ends copied into Unitex

These are the real projects, copied in as they are upstream. Unitex doesn't rewrite them.

| Area | Project | License | Upstream | How it runs in Unitex |
|---|---|---|---|---|
| Videos | [Materialious](https://github.com/Materialious/Materialious) | AGPL-3.0 | `ccfcce7` (1.19.21) | Built as static files into `youtube/`. Unitex Helper is its "companion" (`window.materialiousCompanionFetch`, set by `bridge.js`), so it runs YouTube itself with its "YouTube" backend. |
| Music | [Beatbump](https://github.com/giwty/Beatbump) | AGPL-3.0 | `e0090ab` | Inside Unitex Helper: its published front end (copied from its official image `ghcr.io/giwty/beatbump`, `app/build`) at the extension's root, and its Go server compiled to WebAssembly by `beatbump-helper/`. `extension/unitex-music.js` sends its `/api/v1` calls to that server; its two inline scripts are moved word for word into `beatbump-theme.js` and `beatbump-start.js`. |
| AI | [llama.cpp's web UI](https://github.com/ggml-org/llama.cpp/tree/master/ui) (`llama-ui`) | MIT | `533fce6` | Its own static build of `ui/apps/chat` in `ai/`; its server is `bridge.js` + `window.unitexAi` in `ai.js`: Google's, Bing's and Brave's AI answers through the helper, or an AI on this computer. |
| Shopping (Products, Houses, Cars, Second-hand), Books, Recipes, Events, Movies & TV | [Vendure Angular Storefront](https://github.com/vendurehq/storefront-angular-starter) | MIT | `45b2f4e` | Built with a `unitex` configuration into `shop/` (plain browser files). Vendure's Shop API (its own `schema.graphql`) is answered in the browser from Unitex's product finder: stores are its collections, Store/Condition are its filters, the cart is kept in the browser, and each product links to its store. Books use the same shop, filled from Unitex's book search. With no search, the shop's home shows recommended shelves (recent searches plus each area's shelves) as collections, and the area's categories sit under a Categories menu; picking one searches Unitex. Items without a picture get an emoji cover. The area's sections (Products, Houses…; Books, Free to read…) are the first links of the shop's menu and open that section in Unitex. The cart is Unitex's Saved list (Add to cart reads ♡ Save; the cart button opens Saved). Inside Unitex its Sign In bar and footer are hidden (bridge.js). |
| Browser games | [Bite Arcade](https://github.com/bite-arcade/bite-arcade) | MIT | `c4bab8c` + live site | Its GitHub copy (here) has no games, so `scripts/build-arcade.py` copies its live site (bite-arcade.com: pages, 483 games, thumbnails) into `arcade/` and takes out its branding, links to its other sites, social/SEO metadata and its Playgama partner ID. The games are Playgama's (and a few other publishers'), loaded in a frame as on the original site. |
| Shopping | [PriceBuddy](https://github.com/jez500/pricebuddy) | see its LICENSE | see folder | Copied in, not wired in yet. |
| Apps | [Flathub website](https://github.com/flathub-infra/website) | Apache-2.0 | see folder | Wired in: `appstore/` is its front end built by `scripts/build-flathub.sh` (overlay in `unitex/`); its API is answered in the browser from Unitex's app search (Google Play, App Store, Steam, Microsoft Store, F-Droid, Flathub). |

## Changes made to Materialious

Each is marked "Unitex" in the code.

- `vite.config.ts`: `base` from `BASE_PATH`, so it can be served under `/Unitex/youtube`; no service worker then.
- `src/routes/(app)/+page.svelte` (home): a place for Unitex's area tiles under the big videos (`bridge.js` fills it), and
  with nothing half-watched the big videos are the first popular ones. `src/lib/api/index.ts`, `backend.ts` and
  `homeSections.ts`: "Popular" also works with YouTube (more of the last video search in Unitex, else trending) and is on.
- `src/routes/(app)/+layout.svelte`: inside Unitex, Up next and Settings are in the side bar (Unitex's search bar is the
  top bar), and there's no donation banner.
- Playing: `unitex/` (bundled into `static/unitex-token.js`) runs the server's own code for YouTube's playback token in a
  browser worker, in a blank jsdom page, used by `src/lib/web/youtube/minter.ts`; Materialious's website asks its server
  (`/api/poToken`). Don't make it in the page itself: YouTube rejects those after a minute (see `src/lib/android/youtube/minter.ts`).
  The token is only good with the browser name it was made for (`USER_AGENT` in bgutils-js) on every request: rule 11 in
  `extension/background.js` and `helperHeaders` in `app/electron/main.js`.
  `src/lib/api/youtubejs/video.ts`, `model.ts`, `src/lib/player/manifestFetch.ts`, `sabr/index.ts`, `Player.svelte`: when
  there's no token, or YouTube has no streams, stops them or sends nothing, ask as its other apps (`manifestOnly`), then
  its own player.
- Downloads: `src/lib/web/youtube/download.ts` does in the browser what the server does (`shared/src/download/mux.ts` is
  the file-free part of `merge.ts`); `Download.svelte` is also in each video's menu (`VideoThumbnail.svelte`).
- Ads: `stores/sponsorblock.ts` skips sponsor and self-promotion segments from the start; the setting says "Block ads".

`scripts/build-projects.sh` builds it with Materialious's own settings (`PUBLIC_DEFAULT_SETTINGS={"backendInUse":"yt"}`)
and adds `<script src="/Unitex/bridge.js">` to the built `index.html`. To update it: replace the folder with the new version
and put these changes back on top.

## Changes made to Beatbump (so its server builds for WebAssembly, inside Unitex Helper)

- `backend/_youtube/api/http_client.go`: `getHttpClient()` moved here unchanged from `api.go` (build tag `!js`).
- `backend/_youtube/api/http_client_js.go`: the WebAssembly version, a plain `http.Client{}` so Go uses the browser's fetch.
- `backend/utils/disk_unix.go`: build tag now also excludes `js`; `disk_js.go` answers "no disk".
- `beatbump-helper/`: Unitex's entry point with Beatbump's own route table from `main.go`, and a stand-in for
  `github.com/glebarez/sqlite` that uses ncruces's pure-Go SQLite in memory. Nothing in Beatbump's go.mod changes.

## Changes made to llama.cpp's web UI
- No tracking: it has none of its own. Built without Hugging Face sign-in and sharing (`VITE_PUBLIC_HUGGING_FACE=false`), and
  without tools and MCP servers (`VITE_PUBLIC_AGENTIC=false`), so by itself it only talks to its server, which is Unitex's page.
- `constants/app.constants.ts`: `LLAMA_SERVER`, false in Unitex's build (`VITE_PUBLIC_LLAMA_SERVER=false`): no service worker
  (`hooks/use-pwa.svelte.ts`), context gauge (`ChatFormActions.svelte`, `ChatScreen.svelte`) or reasoning effort (`ModelsSelector.svelte`).
- `routes/(chat)/+page.svelte`: a chat started from a link (`?q=`, Unitex's search bar) is named after its question.
- Unitex's logo instead of its own, with a link home in the open sidebar (`UnitexLogo.svelte`, `SidebarNavigationHeader.svelte`); the top
  right is left free for Unitex's buttons (`ChatScreen.svelte`, `ChatScreenGreeting.svelte`, `ChatScreenMobileHeader.svelte`).
- The list of AIs has the online ones apart from the ones on this computer (`ModelsSelectorList.svelte`); online ones can't be loaded or
  unloaded, and ones that still have to download show it (`ModelLoadControl.svelte`, `ModelsSelectorOption.svelte`).
- What an answer is waiting for is one plain line instead of a "Reasoning" block (`ChatMessageReasoningBlock.svelte`).
- The collapsed sidebar shows its keys wherever the pointer is on it (`SidebarNavigation.svelte`).
- `bridge.js`: its "System" theme is Unitex's, and so are its colours and font.

`scripts/build-projects.sh llama` builds it. To update it: replace the folder with llama.cpp's `ui/` and put these changes back on top.

## Changes made to the Vendure Angular Storefront (all additions; no storefront code edited)

- `angular.json`: a `unitex` build configuration (production settings, `/Unitex/shop/`, `environment.unitex.ts`,
  `tsconfig.unitex.json`, no service worker).
- `tsconfig.unitex.json`: points `apollo-angular/http` at `src/unitex/http-link.ts`, so the storefront's own Apollo
  setup runs its queries against `src/unitex/shop-api.ts` (Vendure's schema with resolvers that read the results
  Unitex's product finder leaves in `sessionStorage["unitex.shop.results"]`) instead of a Vendure server.
- `src/environments/environment.unitex.ts`: base href; `apiHost` is empty, so nothing is fetched from Vendure's demo.
- Inside Unitex, `bridge.js` hides the storefront's own search bar (Unitex's search bar searches the stores), and its
  Vendure branding: the "FREE storefront starter kit" line, the "Vendure Angular Starter" home banner (whose picture
  came from Vendure's demo server; `apiHost` is now empty, so nothing is fetched from it), the logo and the GitHub link.
- Accounts and checkout need a real Vendure server and aren't answered; buying happens at each store.
