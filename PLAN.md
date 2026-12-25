# PLAN.md — Phase 0 Architecture, Tech Stack, Risks & Limits

> [!NOTE]
> **Status:** Phase 0 Complete — **Verified live against `llamapresenter.com`, all 19 `/guides/*`, `/pricing`, and `/studio` via Chrome DevTools MCP.** No app code has been written yet. Waiting for your approval to start Phase 1.

---

## 1. Plain-Language Overview

We are building **ChurchDesk** — a **personal, local-first church presentation desktop app** for both **Windows and Mac**, supporting **4+ connected screens** (projectors, stage display, livestream feeds), **4 starting languages** (English, Tamil, Malayalam, Hindi — expandable later), and a **read-only iPad chord view** over Wi-Fi with full offline fallback (**Option C**).

- **No accounts, no subscriptions, no internet required** for normal services (only optional downloads, web search button, and AI/MCP features use internet/external tools).
- **Your songs belong to you** as plain, readable ChordPro text files in a folder you can open, copy, back up, and move to another computer anytime.
- **No fake buttons:** every phase ships only real, working, tested features, and each phase report labels every item **working**, **partly working**, or **not built**.

---

## 2. Recommended Tech Stack (and Why)

### Choice: **Electron + React + TypeScript + Vite**

Why this is the best fit for your exact requirements (compared to Tauri v2):

| Need | Electron + React + TypeScript | Why It Matters to You |
| --- | --- | --- |
| **Windows + Mac from one codebase** | First-class on both Windows & Mac | One app works everywhere with consistent look & behavior. |
| **4+ full-screen displays** | Mature multi-window display API (`screen`, `BrowserWindow`) | Reliable assignment of Projectors, Stage Display, and Livestream outputs, DPI handling, and screen reconnect detection. |
| **Tamil, Malayalam, Hindi scripts** | Built-in Chromium rendering + HarfBuzz text shaping + bundled Noto fonts | Complex joined characters (conjuncts/vowel signs) in Tamil, Malayalam, and Hindi display crisply and identically on Windows and Mac without OS font mismatches. |
| **Local Wi-Fi server (iPad, OBS, Phone Remote, MCP)** | Built-in Node.js HTTP + WebSocket server inside the desktop app | No separate program to install or keep running. One click starts/stops the QR-code iPad server, OBS browser source, and later MCP server. |
| **Audio routing, video playback, PDF/PPT, NDI** | Strong Node/Chromium ecosystem (`setSinkId` audio routing, FFmpeg, PDF.js, NDI native bridges) | Much fewer cross-platform surprises in Phases 4–7. |
| **Trade-off (honesty check)** | Larger installer (~100–150 MB) and slightly higher RAM use than Tauri | Totally acceptable for a modern Windows/Mac church presentation computer, and saves huge risk/debugging time on multi-screen, fonts, and media. |

*(Minimum extra packages — following our keep-it-simple rule, we will ask your permission before installing anything and keep dependencies lean.)*

---

## 3. How the Pieces Fit Together

```mermaid
flowchart LR
    subgraph Desktop["Desktop App (Windows & Mac)"]
        UI["Operator Control Window"]
        Disp["Multi-Display Manager (4+ screens)"]
        Store["Song Folder (ChordPro UTF-8 .cho files)"]
        Idx["Rebuildable Search Index (SQLite / FTS)"]
        Bak["Auto-Backup & ZIP Export/Import"]
        Srv["Local Wi-Fi Server (HTTP + WebSocket)"]
    end

    Store <--> Idx
    Store --> Bak
    UI --> Store
    UI --> Disp
    Disp --> P1["Projector 1 / Main Screen"]
    Disp --> P2["Projector 2 / Overflow"]
    Disp --> Stage["Stage Display TV"]
    Disp --> Stream["Livestream / Lower-Thirds Screen"]
    UI --> Srv
    Srv --> iPad["iPad Chord View (PWA + Offline Cache + PDF)"]
    Srv --> OBS["OBS Browser Source (Phase 6)"]
    Srv --> Remote["Phone Remote (Phase 7)"]
    Srv --> MCP["Local MCP Server (Phase 7, off by default)"]
```

### Key Data Structure (Song Storage)
- Visible user folder (configurable in Settings), e.g. `My Church Library/`:
  - `songs/` — **one UTF-8 `.cho` file per song** (human-readable ChordPro format).
    - Metadata directives: `{title:}`, `{x_alt_title:}`, `{artist:}`, `{copyright:}`, `{key:}`, `{tempo:}`, `{x_section_order:}`
    - Fixed section IDs: e.g. `{start_of_verse: id=v1 label="Verse 1"}` ... `{end_of_verse}`
    - Extra languages linked directly to the **exact same section IDs** (`id=v1 lang=ta`, `id=v1 lang=ml`, `id=v1 lang=hi`) so translations never drift out of sync.
  - `playlists/` — readable JSON service playlists referencing songs/items by ID/filename.
  - `bibles/` — imported open/licensed Bible files.
  - `media/` — your images, videos, backgrounds, and audio tracks.
  - `backups/` — automatic rolling timestamped ZIP backups.
  - `cache/search-index.db` — rebuildable index (delete it anytime and click **Rebuild Index**; zero data loss).
  - `fonts/` — bundled Noto Sans / Noto Sans Tamil / Noto Sans Malayalam / Noto Sans Devanagari + folder for expandable language packs.

---

## 4. iPad Chord View — Offline Mode (Option C)

1. **Same Wi-Fi / Hotspot (no internet needed):** Desktop app shows a QR code + short local address + 4–6 digit PIN. iPad Safari scans and opens it directly.
2. **Installable offline copy (PWA):** Once connected, the iPad offers **"Add to Home Screen"** and caches the app + current playlist (or entire library on tap) inside iPad Safari storage.
   - Live **Sync ON**: follows section and slide via WebSocket (read-only).
   - **Sync OFF**: browse/scroll/open any song freely; **Back to Live** snaps back in one tap.
   - **Wi-Fi drop**: keeps showing the current song and reconnects automatically.
   - **Zero control**: server exposes **read-only** endpoints to the iPad token — it physically cannot advance slides or change settings.
   - **Local transpose & text size**: stored only in the iPad browser, never touching the desktop `.cho` file.
3. **Emergency PDF / offline bundle:** One-tap export produces a clean chord-sheet PDF (or standalone offline HTML packet) you can save to Apple Books / Files before Sunday service.

---

## 5. Security & Safety Guardrails

- **No secrets in code or git:** strict `.gitignore` covering `.env*`, keys, local databases, backups, and personal library folders. Pre-commit check scans staged diffs for accidental secrets/tokens.
- **PIN protection:** iPad chord view (and Phase 7 phone remote) use hashed PINs with random salt, `httpOnly` + `SameSite` session cookies, and rate limiting against guessing (e.g., max attempts before cooldown).
- **Separate read-only vs control tokens:** iPad chord view token can **only read** songs/state — never send control commands. Phase 7 phone remote will require its own separate PIN/session.
- **Safe file handling:** Song import, ZIP restore, Bible import, and media paths validate and resolve paths strictly inside the library root (blocks zip-slip and path-traversal attacks).
- **No XSS or unsafe rendering:** All lyrics, titles, ChordPro text, and imported files are rendered safely as escaped text (never raw `innerHTML` or `eval`).
- **Safe browser search fallback:** Opening a web search for missing lyrics only opens an encoded search URL in your normal browser — zero background scraping or fetching of unknown sites.
- **Dependency safety:** Native package audit run before each phase sign-off; ask before installing any new tool or package.
- **Local MCP server (Phase 7):** Disabled by default, bound only to `127.0.0.1` (this PC only), requires a generated local token, and asks confirmation before destructive edits.

---

## 6. What Cannot Be Matched (Honest Limits)

1. **Proprietary branding & copyrighted assets from Llama Presenter:**
   - You confirmed Llama Presenter's **name and logo** are protected, while asking to replicate everything else closely.
   - To keep your app and GitHub repository clean and safe: I **will not** copy Llama Presenter's name, logo, verbatim site text, or downloaded artwork/video backgrounds (original artwork/backgrounds and written text are automatically protected by copyright even without a separate notice).
   - **What we *will* match closely:** all **features, workflows, panel concepts, controls, dark studio layout feel, and ergonomics**, paired with clean **original name/logo** and **royalty-free/user-supplied/generated backgrounds** (including the Phase 7 background video maker!).
2. **Unverified reference site details:**
   - All **19 official guides**, `/pricing`, `/features`, `/desktop-app`, and the live **Studio console (`/studio`)** have now been inspected directly via Chrome DevTools MCP (only `llamapresenter.com` was accessed). Only 4 small items remain `unclear` (exact `.llama` schema, phone remote layout, Keystone/Picture slider bounds, and Template Editor sub-controls — all noted at the bottom of `FEATURES.md`).
3. **Auto-downloading / scraping lyrics from websites:**
   - Intentionally excluded per your prompt and copyright safety — we use the browser search button + quick-import paste box.
4. **Copyrighted Bible translations:**
   - Cannot bundle restricted translations. Only public-domain / open-licence Bibles or files you legally provide are allowed.
5. **External runtimes requiring separate install (ask first):**
   - **NDI** (Phase 6) needs the free NDI Runtime installed on Windows/Mac.
   - **PowerPoint fidelity** (Phase 7) with complex animations/transitions requires Microsoft PowerPoint or LibreOffice installed to convert slides accurately.
   - **Background video maker** (Phase 7) works best with FFmpeg bundled or installed locally.
6. **Mac app signing & Gatekeeper / Windows SmartScreen:**
   - Unsigned personal builds work locally, though Windows/Mac may show an "unverified developer" prompt on first launch unless you add your own signing certificate later (which costs money — I will never spend money).
7. **iPad Safari offline storage eviction:**
   - If an iPad runs low on storage, Safari may clear cached browser data unless opened as a Home Screen PWA. Mitigated by Option C's manual **Refresh Offline Copy** button + one-tap PDF/offline bundle export.

---

## 7. Key Risks & How We Reduce Them

| Risk | Impact | Mitigation |
| --- | --- | --- |
| **Tamil / Malayalam / Hindi font shaping bugs** | Broken/disconnected letters on projector | Bundle verified Noto fonts inside the app, test complex real-world lyrics in every phase, and verify line-wrapping rules early in Phase 1. |
| **4+ screen unplug/reconnect or DPI scaling mismatch** | Output jumps to wrong screen or looks blurry | Assign screens by stable display ID/label + offer one-click **Identify Screens** & **Test Patterns** + graceful fallback if a display disappears mid-service. |
| **Cloudflare / site access differences** | Previously blocked automated browser | Resolved! Inspected all 19 guides + live `/studio` directly via Chrome DevTools MCP in your open tab. |
| **Church Wi-Fi drops / IP changes during service** | iPad disconnects mid-song | Option C local caching + auto-reconnect WebSocket + keep current song displayed + static fallback QR/URL notice + PDF export backup. |
| **Data loss or broken `.cho` edits** | Missing songs before Sunday | Atomic file writes (write temp file, then swap), rolling automatic backups, ZIP export/import, and rebuildable search index. |
| **Windows vs Mac differences** | Features work on Windows (my test PC) but fail on Mac | Stick to cross-platform Electron/Node APIs, avoid Windows-only paths (`\` vs `/`), and clearly label any Mac-only check as "needs manual test on Mac" in each phase report. |
| **Audio/video lag across 4+ displays** | Stuttering video backgrounds | Hardware-accelerated video decoding, avoid heavy layered blur/shadow effects on live outputs, and allow lowering preview resolution if needed. |

---

## 8. Phase-by-Phase Roadmap & Approval Gates

One phase at a time. After each phase: automated tests + visual checks + plain-language status report (`working` / `partly working` / `not built`) + git commit pushed to `https://github.com/jackmaafc/Llama-presenter` (once you approve the remote and commit flow).

1. **Phase 1 — Core Foundation:** Song folder (`.cho` UTF-8 + fixed section IDs + linked Tamil/Malayalam/Hindi), rebuildable search index, single search box + browser web search button, quick-import splitter with full manual editing, library export/import + auto-backups, playlists, 4+ display projector output manager, basic live preview, language font pack settings.
2. **Phase 2 — iPad Chord View (Option C):** Local Wi-Fi server, QR code, hashed PIN + rate limiting, read-only chords-above-lyrics view, Sync ON/OFF + 1-tap return, local transpose & text size, Wi-Fi drop resilience, installable offline PWA cache, one-tap PDF / offline bundle export.
3. **Phase 3 — Bible Module:** Fast verse & keyword search, multi-language/bilingual display (English, Tamil, Malayalam, Hindi + expandable), licence-checked Bible file importer (OSIS/USFM/XML/JSON), live display & playlist integration.
4. **Phase 4 — Visuals & Media:** Slide templates/themes, image & looping video backgrounds, local media library + smart media playlists + Media Inspector (waveforms/audio), smooth slide transitions (type, speed, direction, favorites, global/per-song/per-slide overrides).
5. **Phase 5 — Stage & Automation:** Stage display layout (current/next slide, clocks, agenda timers, private stage messages), timers/clocks, stage & congregation messages, animated/timed props, Audience Looks (4+ screen presets with A–D quick-access buttons), Actions (one-click automation macros), display test patterns (`Blend Grid`, `Color Bars`, `Gradients`, `Solid Colors`, `Checkerboards`, `Focus`) & screen ID overlay.
6. **Phase 6 — Broadcast & Audio:** Decoupled lower thirds + speaker name cards, transparent OBS/vMix/Ecamm Browser Source, NDI output/input (optional runtime) + Syphon note on Mac, docked Studio background music player with trim/fade/crossfade/ducking, per-output audio channel/device routing.
7. **Phase 7 — Pro Tools & AI:** PowerPoint (`.pptx`), PDF & OpenDocument (`.odp`) import (plus `.llama` if format spec is available), ProPresenter `.pro`/`.proBundle` import, separate PIN-protected phone remote (controls allowed), local opt-in MCP server for AI agent, local background video maker.

---

## 9. Tools Already Checked & What We Will Ask Before Installing

I checked your PC (read-only, nothing installed or changed):
- **Node.js:** `v26.2.0` (already installed)
- **npm:** `11.13.0` (already installed)
- **Git:** `2.56.1.windows.2` (already installed)
- **Google Chrome:** `159.0.8154.59` (already installed — meets the Chrome 144+ requirement if you add the Chrome DevTools plugin)

When you approve Phase 0 and we start Phase 1, I will ask your permission before installing:
- **npm packages** for the desktop app (Electron, React, TypeScript, Vite, SQLite/FTS or lightweight index, QR code generator, ChordPro parser helper if needed, ZIP backup helper, PDF generator) — exact list and sizes shown before installing.
- *(Later phases only, asked separately)*: NDI Runtime (Phase 6), FFmpeg (Phase 7 video maker), LibreOffice (optional Phase 7 PowerPoint conversion).

---

## 10. Approved Phase 0 Decisions

1. **App name:** **ChurchDesk** (original branding matching the verified dark studio palette `#1E1E1E` / `#363636` / `#FDF7E8` / `#FCDF50` and 4-zone console layout).
2. **Tech stack:** **Electron + React + TypeScript + Vite** approved.
3. **GitHub remote:** Git initialized locally and linked to `https://github.com/jackmaafc/Llama-presenter` (commits pushed after each passing phase).
4. **Next step:** Approve the lean Phase 1 npm package list (all free / \$0) before installing.

---

## 11. Phase 2 Status (v0.2.0 — iPad Chord View + Option C Offline Mode)

**Working & verified (automated tests + Electron visual checks):**
- Shared chord transposer (`src/shared/transpose.ts`): transposes major/minor/7th/maj7/sus/add/slash chords (`-12..+12`) with `#`/`♭` enharmonics while preserving Tamil, Malayalam, and Hindi UTF-8 text identically.
- Hashed PIN auth & per-IP rate limiter (`electron/services/pinAuth.ts`): random-salt `crypto.scryptSync`, `crypto.timingSafeEqual`, `crypto.randomInt` 6-digit PIN generator, 5 attempts / 15-minute lockout (`HTTP 429`), in-memory session tokens (`HttpOnly; SameSite=Strict` cookie — `Secure` omitted only on local-LAN plain HTTP so iPad Safari sends the cookie), immediate revocation on PIN change or server stop. Raw PIN hash is never sent to the renderer.
- Local Wi-Fi read-only HTTP + SSE server (`electron/services/ipadServer.ts`): detects LAN IPv4 addresses via `os.networkInterfaces()`, generates scannable QR code via `qrcode`, serves bundled Noto `.woff2` fonts via allowlisted exact filenames (`/fonts.css` + `/fonts/*`), enforces strict security headers (`nosniff`, `DENY`, `no-referrer`, CSP without `unsafe-inline`), rejects path traversal (`400`/`404`) and mutating API requests (`403`/`405`).
- Standalone iPad Safari web app (`electron/web/`): PIN login + Sign Out, live Sync ON (SSE auto-scroll + amber live highlight), Sync OFF free browsing + one-tap Back to Live, per-iPad `localStorage` transpose / text size / show-hide chords / language picker, Wi-Fi drop reconnect with exponential backoff, zero `innerHTML` with user data, Service Worker + `manifest.webmanifest` + Refresh Offline Copy caching.
- Option C Offline HTML Songbook (`exportOfflineHtmlSongbook`): single self-contained zero-external-URL read-only HTML file with neutralized JSON script payload, full Tamil/Malayalam/Hindi support, transpose, text size, language picker, playlist filter, and safe `textContent`/`createElement` rendering.
- Desktop `iPad Chords` modal (`IpadChordModal.tsx`) wired to TopBar, live state broadcast, and clean shutdown on `before-quit` / `will-quit`.

**Partly working (known limitation documented honestly):**
- **Printable Chord PDF (`exportChordPdfBytes` using `pdf-lib`)**: works cleanly for English/Latin chord-above-lyrics sheets and never crashes on Tamil, Malayalam, or Hindi input, but `pdf-lib`'s built-in Helvetica WinAnsi fonts cannot shape Indic scripts — Tamil/Malayalam/Hindi lines are skipped safely with an explicit warning directing users to the **Offline HTML Songbook** or live iPad Chord View for full script fidelity.

**Needs real hardware verification:**
- Physical iPad Safari over church Wi-Fi / phone hotspot (verifying cookie behavior, "Add to Home Screen" standalone launch, Service Worker offline reload in Airplane Mode, and Windows/macOS firewall prompt handling).
