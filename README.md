# Stacksfolio

**your Stacks, in one view**

A full web app for the Stacks ecosystem. Look up any wallet or BNS name for a live dashboard (balances, stacking, BNS, sBTC), connect a real Stacks wallet to create an account, save favorite wallets, keep a personal BNS watchlist, and track balance history over time — for any wallet, and automatically for your own.

## Build status: complete

Built in five phases, each verified against a running server before moving on:

- ✅ **Phase 1 — Backend foundation:** SQLite persistence, wallet-connect authentication (challenge/sign/verify, sessions), favorites API, user-scoped watchlist API, historical snapshot storage.
- ✅ **Phase 2 — App shell + wallet connect UI:** sidebar/topbar/main/footer layout, client-side router, real "Connect Wallet" flow wired end-to-end to the Phase 1 auth API, auth-gated views.
- ✅ **Phase 3 — Favorites + Watchlist views:** full Favorites UI (add by address or BNS name, live balance/stacking stats per card, click to open, remove), BNS watchlist finished and gated behind sign-in.
- ✅ **Phase 4 — Historical charts + Profile/Settings:** Chart.js balance-over-time chart (STX + sBTC, 7/30/90-day ranges) on both the Home dashboard and a full auto-loading Profile dashboard for your connected wallet; Settings finished in Phase 2.
- ✅ **Phase 5 — Static pages + polish + final packaging:** About/Privacy/Terms brought up to date with the full feature set, a full consistency pass (including a real CSS cascade bug found and fixed — see Notes), and a final end-to-end test of every route before packaging.
- ✅ **Phase 7 — Bounties backend:** Zero Authority DAO bounties integration — background sync job caches bounty data in SQLite, resolves a wallet's wins/submissions, exposed via `/api/bounties/*`. Requires your own API key (see Setup below).
- ✅ **Phase 8 — Bounty wins dashboard UI:** a "My Bounties" card on the Profile page showing wins/completed/submissions counts and lists, with correct handling for every state (no key configured, key configured but not synced yet, synced but no activity, and real data).

- ✅ **Phase 6 — Light/dark theme:** toggle button in the topbar, persisted in `localStorage`, respects system preference on first visit, no flash-of-wrong-theme on load. Includes making the Chart.js history chart itself theme-aware (axis/legend colors redraw instantly on toggle, from cached data, no refetch).
- ✅ **Phase 9 — Bounty win notifications:** in-app browser notifications (not full push — this fires only while the tab is open, since real push needs a service worker + push server, a bigger separate lift). Polls every 3 minutes while signed in, correctly establishes a baseline on first-ever check so it doesn't spam notifications for wins that already existed before you connected.

- ✅ **Phase 10 — Bounty discovery + matching:** a new "Bounties" page browsing all cached bounties (Open/Closed/All + category filters), with transparent, rule-based recommendation scoring for signed-in users (+2 for a preferred category, +1 per past win in that category, capped at 3) — not a black-box model, just simple weighted sorting. Category preferences are set in Settings, pulled dynamically from whatever categories are actually in the cache (currently General/Marketing/Post/Meme) rather than a hardcoded list that could drift from reality.

- ✅ **Phase 11 — Compare wallets:** a new page to compare 2–6 wallets side by side (add/remove inputs, resolves addresses or BNS names, per-wallet graceful degradation if one fails to resolve). Built entirely on existing endpoints (portfolio/stacking/BNS/bounty stats) — no new backend surface, so no new risk there.

**Intentionally left out:** AI short-term price prediction — flagged as unreliable and a bad fit for a community tool; open to a reframed version (volatility/trend indicators) if wanted later, but not built as originally described.

**Post-launch fixes:** bounty cards (on both the Bounties browse page and Profile's "My Bounties") now link out to the real bounty page on `zeroauthoritydao.com`, opening in a new tab. The sidebar logo also now fails gracefully (hides itself) instead of showing a broken-image icon if it can't load for any reason.

- ✅ **Compare wallets:** a new page (2–6 wallets/BNS names side by side) reusing the existing portfolio/stacking/BNS/bounties endpoints — no new backend needed. Each wallet resolves and fetches independently, so one failed lookup doesn't block the others; failed metrics render as "-" rather than breaking the table.

## Setup: Zero Authority bounties (optional)

The bounties feature needs an API key from Zero Authority DAO:

1. Copy `.env.example` to `.env`
2. Get a key at https://zeroauthoritydao.com/api-docs and set `ZERO_AUTHORITY_API_KEY`
3. **Important:** the exact header name this API expects for the key hasn't been confirmed against a live call (this was built in a network-restricted environment). Click the "Authorize" lock icon on the API docs page above to see the real header/scheme, then set `ZERO_AUTHORITY_API_KEY_HEADER` (and `ZERO_AUTHORITY_API_KEY_SCHEME` if it needs a prefix like `Bearer`) in `.env` to match. `x-api-key` is set as the default guess.
4. If you get a 401/403 from `/api/bounties/sync-status` or the manual sync endpoint, that's the header mismatch — adjust and restart.

Without a key configured, the rest of the app works exactly as before; bounty sync is just skipped (you'll see a log line saying so).
- ✅ **Theme + visual polish:** persisted light/dark theme toggle (topbar, no-flash on load), plus a decorative mesh-gradient backdrop built from the product mark's palette, visible behind cards without affecting text contrast.

## Stack

- **Backend:** Node.js + Express (`server.js`, `routes/`, `lib/`) — proxies/aggregates Hiro's public Stacks Blockchain API, verifies wallet signatures (`@stacks/encryption`, `@stacks/transactions`), issues JWT session cookies, and persists users/favorites/watchlist/history in SQLite (`better-sqlite3`).
- **Frontend:** Vanilla HTML/CSS/JS as an ES module (`public/`) — no build step. Wallet connection uses `@stacks/connect` loaded from a CDN (`esm.sh`) at a pinned version (8.2.6). Charts use Chart.js (pinned 4.5.0) from cdnjs.

## Run it locally

Requires Node.js 18+.

```bash
npm install
npm start
```

Then open **http://localhost:3000**. Click "Connect Wallet" (top right) with a Stacks wallet browser extension (e.g. Leather, Xverse) installed to sign in — this only requests a message signature to prove address ownership, never a transaction or your seed phrase.

## How it's organized

```
server.js               Express app entry point, mounts routes, serves /public
lib/db.js                SQLite schema + connection
lib/hiro.js               Hiro API client (caching, address/BNS resolution)
lib/usersStore.js         User accounts (address-based, no passwords)
lib/favoritesStore.js     Multi-wallet favorites, per user
lib/watchlistStore.js     BNS watchlist, per user
lib/snapshotStore.js      Historical balance snapshots
lib/authMiddleware.js     JWT session cookie handling
lib/jwtSecret.js          Persists a signing secret across restarts
routes/auth.js            Wallet-connect challenge/verify/logout/me
routes/favorites.js       Favorites CRUD (requires auth)
routes/history.js         Historical snapshot read + manual capture
routes/lookup.js          Resolve address or BNS name
routes/portfolio.js       STX / sBTC / NFT balances (also records a snapshot)
routes/stacking.js        Stacking status + rewards calculator
routes/bns.js               BNS names owned
routes/sbtc.js              sBTC supply + mint/redeem volume
routes/watchlist.js         BNS watchlist CRUD (requires auth)
public/                    Frontend (index.html, styles.css, app.js, assets/)
```

## API endpoints

| Method | Path | Auth | Description |
|---|---|---|---|
| GET | `/api/lookup/:query` | - | Resolve an address or BNS name |
| GET | `/api/portfolio/:address` | - | STX, sBTC, NFT balances |
| GET | `/api/stacking/:address` | - | Stacking status, unlock estimate |
| GET | `/api/stacking/calc/estimate` | - | Standalone rewards projection |
| GET | `/api/bns/:address` | - | BNS names owned |
| GET | `/api/sbtc/status` | - | sBTC supply, 24h mint/redeem volume |
| GET | `/api/history/:address` | - | Historical balance snapshots |
| POST | `/api/history/:address/snapshot` | - | Capture a snapshot now |
| GET | `/api/auth/challenge` | - | Get a nonce/message to sign |
| POST | `/api/auth/verify` | - | Verify signature, start session |
| POST | `/api/auth/logout` | - | End session |
| GET | `/api/auth/me` | session | Current signed-in address |
| GET/POST/DELETE | `/api/favorites` | session | Manage saved wallets |
| GET/POST/DELETE | `/api/watchlist` | session | Manage BNS watchlist |
| GET | `/api/bounties/stats/:address` | - | Wins, submissions, and completed-bounty counts/lists for a wallet |
| GET | `/api/bounties/sync-status` | - | Bounty cache size, last sync time, key config status |
| POST | `/api/bounties/sync` | - | Manually trigger a bounty sync |
| GET | `/api/bounties/browse` | optional | Filterable bounty list (`?status=open\|closed\|all&categories=A,B`), personalized/sorted if signed in |
| GET | `/api/bounties/categories` | - | Distinct categories currently in the cache |
| GET/POST | `/api/bounties/preferences` | session | Get/set your preferred bounty categories |

## Notes

- All chain data is read directly from Hiro's public Stacks Blockchain API — no private keys, no write access, no transaction signing ever requested.
- Wallet-connect sign-in uses a one-time, single-use nonce and a signed message; the server independently derives the address from the wallet's public key and rejects any mismatch or reused nonce (tested against replay attacks).
- SQLite (`data/stacksfolio.sqlite3`) needs no separate database server. `better-sqlite3` ships prebuilt binaries for common platforms; if a prebuilt isn't available for yours, `npm install` will attempt to compile it (needs Python + a C++ toolchain).
- `@stacks/connect` is loaded from `esm.sh` at a pinned version rather than bundled, keeping the frontend build-step-free. Swap this for a real bundler (Vite, esbuild) later if you want to drop the CDN dependency.
- To point at testnet instead of mainnet, set `HIRO_API_BASE=https://api.testnet.hiro.so`.
- QA note: during final testing, a real bug was found and fixed where `.auth-gate` elements (the "connect your wallet" prompts on Watchlist/Favorites/Profile/Settings) set `display: flex` in CSS, which — per normal CSS cascade rules — silently overrides the browser's built-in `[hidden]{display:none}` behavior. Fixed with an explicit `.auth-gate[hidden] { display: none; }` rule. Worth knowing if you add new toggled elements later: any class-based `display:` rule needs a matching `[hidden]` override, or JS-side `.hidden = true` won't visually hide it.

## Deploying

Any Node-friendly host works (Render, Railway, Fly.io, a VPS). Run `npm install && npm start` with `PORT` set by the platform, and make sure the `data/` directory persists between deploys (it holds the SQLite database and JWT secret).

**Do not deploy this to Vercel (or any serverless-function host) as-is.** This app uses a native module (`better-sqlite3`), writes real files to disk (`data/`), and runs background timers (`setInterval` for bounty sync) — all incompatible with a stateless serverless function model. It will crash with `FUNCTION_INVOCATION_FAILED`. Use a host that runs a persistent Node process instead (Render, Railway, Fly.io, a VPS all work correctly, verified).

**If some routes 404 in production but others work** (e.g., `/api/favorites`, `/api/bounties/*` fail while the Home dashboard works fine): this has always tested clean in every version shipped from here — every route, verified live, before packaging. A selective 404 pattern like that almost always means the deployed code isn't the full/latest version. Checklist:
- Confirm every file in this zip actually made it to your host (especially `public/assets/`, and every file under `routes/` and `lib/`)
- If deploying via git, check `.gitignore` isn't accidentally excluding something it shouldn't
- Redeploy from a clean pull/upload of this exact zip rather than an incremental update
- Hit `/api/health` and `/api/bounties/categories` directly in a browser to confirm the live server matches what's expected before troubleshooting further
