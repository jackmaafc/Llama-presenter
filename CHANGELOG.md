# Changelog

All notable releases of **ChurchDesk** are documented in this file.

---

## [v0.8.0] — Phase 8: Packaging, First-Run Onboarding Tour, Visual QA Polish & FFmpeg/LibreOffice Bridges

### Added
- **Desktop App Packaging (`electron-builder.yml` & `scripts/generate-icons.mjs`):**
  - Generated original multi-resolution `build/icon.png` (512×512) and `build/icon.ico` (16–256px) directly from the ChurchDesk logo mark.
  - Added `build:icons`, `dist:dir`, `dist:win` (NSIS `.exe` + portable), and `dist:mac` (`.dmg` + `.zip` for arm64 & x64) scripts.
  - Moved `electron` to `devDependencies` and added `author` field in `package.json`; verified `npm run dist:dir` builds `release/win-unpacked/ChurchDesk.exe`.
- **Optional Local FFmpeg & LibreOffice Bridges (`electron/services/mediaBridgeService.ts`):**
  - Safe `execFile`-based **FFmpeg** `.webm` → H.264 `.mp4` transcoding (`-c:v libx264 -pix_fmt yuv420p -movflags +faststart -an`), wired into **Video Studio** (`Also transcode to universal H.264 .mp4` when FFmpeg is detected) and **Media Inspector** (`Convert to MP4 (FFmpeg)`).
  - Safe `execFile`-based **LibreOffice + Poppler (`pdftoppm`)** slide rasterization attaching `cdmedia://` PNG slide images onto imported `.pptx`/`.odp`/`.pdf` decks when installed locally (with honest fallback when absent).
  - Projector renders rasterized slide images cleanly with `object-fit: contain`.
- **Accessible First-Run Onboarding Walkthrough (`OnboardingModal.tsx`):**
  - Keyboard-accessible 7-step setup tour (`ArrowLeft`/`ArrowRight`, `Escape` to skip, focus management, ARIA dialog/progress semantics) shown automatically when `settings.onboardingCompleted === false` and re-openable anytime from **Settings → About → Start Welcome Tour**.

### Fixed (Live Electron Visual QA)
- Refactored `TopBar` layout, removed wrapping `"Phase 7"` badge, switched secondary actions (`Import`, `New Song`, `Templates`, `Studio`) to crisp icon pills, and tightened spacing so every control fits on one clean row with zero clipping at `1426×827`.
- Stacked labels and full-width inputs/textareas inside `PresentationsView` (`Decks`) slide editor and added clean 3-line clamping on slide preview cards.
- Aligned `Resolution` and `Quality` dropdowns horizontally inside `VideoStudioModal`.
- Cleaned up `mini-preview-badge` placement inside `RightOutputRail` so live lyrics never overlap the badge.

### Added (Auto-Updates via GitHub Releases)
- **Incremental Auto-Updater (`electron-updater` & `UpdateService`):**
  - Configured `electron-builder.yml` with GitHub Releases publish target (`jackmaafc/Llama-presenter`) and NSIS `differentialPackage: true` (`.blockmap` chunked incremental downloads).
  - Added `.github/workflows/release.yml` so every push to `main` runs `typecheck` + `test`, computes `major.minor.<run_number>`, and publishes Windows (`.exe` + `.blockmap` + `latest.yml`) and macOS (`.dmg`/`.zip` + `.blockmap` + `latest-mac.yml`) releases automatically using `GITHUB_TOKEN`.
  - Added **Settings → Updates** tab (`UpdatesSettingsPanel.tsx`) with version/mode status, **Check for Updates**, **Auto-download incremental updates** toggle, download progress bar, plain-text release notes, and an always-visible **`Restart to Install`** button (disabled until download completes, enabled in ChurchDesk gold accent once ready to relaunch).
  - Added subtle amber update-ready dot indicator on the TopBar Settings button.

---

## [v0.7.0] — Phase 7: Presentations, Importers, Phone Remote, Local MCP Server, Video Studio & Shortcuts

### Added
- **Presentations Workspace (`Decks` tab & `presentations.json`):**
  - Built-in presentation templates (*Sunday Welcome Pack*, *Sermon Outline*, *Tithes & Offering*, *Blank Deck*), slide grid with live click-to-present, slide add/duplicate/delete/reorder, private speaker notes, BG/text colors, **Loop slides**, and whole-deck + per-slide **Show on stream** toggles.
  - Safe local importers for PowerPoint (`.pptx`), OpenDocument (`.odp`), and PDF (`.pdf` metadata/page stubs via `pdf-lib`) with zip-slip/size/XML guards and read-only LibreOffice detection.
- **ProPresenter Song Importer (`LibrarySidebar` upload button & `ProPresenterImportModal`):**
  - Imports `.pro6` XML (including base64 RTF decoding), JSON `.pro`, `.proBundle` ZIP archives, and best-effort embedded RTF extraction for binary `.pro` files. Automatically deduplicates repeated lyric slides and previews extracted sections before saving.
- **PIN-Protected Phone Remote Control (`Remote` button, `RemoteServer` & `electron/web/remote.*`):**
  - Separate local Wi-Fi operator control server (default port `41702`) with its own hashed PIN (`remotePinHash`), rate limiter (`HTTP 429`), `HttpOnly; SameSite=Strict` session cookie (`cd_remote_session`), cross-origin `Origin` checks, QR code, and mobile touch UI (Prev/Next slide, Jump to Slide, Blank Audience/Stream/Stage, Clear Lyrics/All, Looks A–D, Stage Timer controls, quick Stage Message, and Playlist switcher).
- **Local Opt-In MCP Server for AI Agents (`Settings → Agents (MCP)` & `McpServer`):**
  - Off by default, bound strictly to `127.0.0.1` (default port `41703`), blocks browser `Origin` headers, requires rotatable bearer token (`timingSafeEqual`), implements JSON-RPC 2.0 MCP (`initialize`, `ping`, `tools/list`, `tools/call`), exposes content-only tools (songs, playlists, presentations, templates, media, looks), logs recent tool activity, and provides copy-paste setup snippets for Claude Code, Codex CLI, and Gemini CLI. Live-control tools are never exposed over MCP.
- **Background Video Maker (`Studio` button, `MediaTray → Make Video…` & `VideoStudioModal`):**
  - 12 original procedural Canvas 2D seamless-loop looks (*Dawn Rays*, *Soft Bokeh*, *Slow Clouds*, *Golden Dust*, *Deep Ocean*, *Prism Drift*, *Starfield*, *Aurora Veil*, *Warm Ember*, *Stained Light*, *Minimal Breathing*, *Geometric Mesh*), 6 colourway presets + custom hex stops, loop length, speed cycles, resolution/quality presets, local `.webm` export via `MediaRecorder` saved through magic-byte-validated `MediaService.importBuffer()`, and read-only FFmpeg detection.
- **Custom Keyboard Shortcuts (`Settings → Shortcuts`):**
  - Editable keybindings for live controls, output blanking, Looks A–D, search focus, and workspaces with real-time conflict detection and Reset Defaults.
- **Backup & Secret Security:**
  - Included `presentations.json` in rolling backups and ZIP export/import while stripping `ipadPinHash`, `remotePinHash`, `streamToken`, and `mcp.token` (and forcing `mcp.enabled: false`) on external portable ZIP exports.

---

## [v0.6.0] — Phase 6: Broadcast Lower Thirds, OBS Browser Source, NDI Readiness, Music Player & Audio Routing

### Added
- **Broadcast Lower Thirds & Speaker Name Cards (`Broadcast` workspace):**
  - Live transparent-checkerboard preview (`LowerThirdPreview`) supporting **Live Output**, **Sample Song**, and **Sample Scripture** modes.
  - 5 band styles (`clean-bar`, `glass-pill`, `accent-left`, `solid-strip`, `minimal-shadow`), 4 positions (`bottom-center`, `bottom-left`, `bottom-right`, `bottom-full`), bottom/side margins, font scale, alignment, max lines, transitions (`fade`, `cut`, `slide-up`), reference/chord toggles, plate opacity/radius/blur, and custom colors.
  - Single-language English (`['en']`) default for Stream lower thirds, synced single-source-of-truth between the left rail **STR** column, Display Manager, and **Broadcast** language pills without affecting Audience or Stage.
  - Reusable **Speaker Name Cards** with accent color, **Manual** or timed **Auto-Dismiss** (`5s`–`60s`), and instant **Show / Hide** live control.
- **Transparent OBS / vMix / Ecamm Browser Source (`StreamServer` & `electron/web/lower3rd.*`):**
  - Dedicated lightweight local HTTP + Server-Sent Events (SSE) server (`127.0.0.1:41710` by default) serving `/lower3rd` and `/stream` with native `rgba(0, 0, 0, 0)` transparency and bundled offline Noto Sans fonts (`Noto Sans`, `Noto Sans Tamil`, `Noto Sans Malayalam`, `Noto Sans Devanagari`).
  - Zero `innerHTML` and strict CSP compliance in `lower3rd.js`, token-protected access (`?token=` / `Authorization: Bearer`) with immediate SSE revocation on **Refresh Stream Token**, live viewer count badge, and an optional **Local Read-Only Without Token** toggle restricted strictly to loopback (`127.0.0.1` / `::1`) sockets.
- **Honest Cross-Platform NDI Runtime Readiness (`ndiService.ts` & `Broadcast → NDI Status`):**
  - Read-only inspection of standard Windows (`NDI 6/5/4 Runtime`, `NDI 6 Tools`, `NDI_RUNTIME_DIR_V*`) and macOS (`/Library/NDI SDK for Apple/lib/macOS/libndi.dylib`, `/usr/local/lib/libndi.dylib`, `/opt/homebrew/lib/libndi.dylib`, `/Library/Application Support/NewTek/NDI/libndi.dylib`) paths with plain-language setup and macOS Syphon notes and zero unapproved runtime downloads or fake sender buttons.
- **Docked Music Player & Playlists (`Right Rail → Music` tab & `cdaudio://`):**
  - Dual-deck Web Audio engine (`audioEngine.ts`) with smooth crossfades/fade-outs (`0–5000 ms`), **Shuffle**, **Next / Loop / Stop** playback modes, per-track **Trim In / Trim Out** & volume, speaker **Duck** attenuation, scrub bar, and drag-and-drop / file-dialog import (`.mp3`, `.wav`, `.m4a`, `.aac`, `.ogg`, `.flac`) validated by magic-byte sniffing and served safely over `cdaudio://`.
  - Playlist creation, renaming, deletion, track reordering, and automatic audio duration probing.
- **Audio Output Routing (`Settings → Audio`):**
  - Select **2**, **4**, **8**, or **16** output channels (clamped to hardware `maxChannelCount`), independent `setSinkId` output device routing for **Background Music**, **Video / Media Slide**, and **Preview / Inspector** (with graceful fallback), **Master Level** (`-60 dB` to `+6 dB`), **Audio Delay** (`0–500 ms`), and **Speaker Ducking** target attenuation.
- **Shell, Clear Strip & Backup Security Integration:**
  - Added `Broadcast` workspace button + live viewer badge in `TopBar`, `Stream` lower-third preview and `Audio` clear button in `RightOutputRail`, document-level drag/drop navigation guard, and `audio-library.json` persistence in rolling backups and ZIP export/import (stripping `streamToken` alongside `ipadPinHash` on external exports).

---

## [v0.5.0] — Phase 5: Stage Display, Timers, Messages, Props, Audience Looks, Actions & Test Patterns

### Added
- **Stage Display (`Stage` workspace & `STAGE` output):**
  - Confidence monitor displaying **Current Slide** (with optional chords via **Show Chords on Stage**), **Next Slide** (for both songs and Scripture), live **Clock**, active **Agenda** timer, and private **Stage Message**.
  - Top bar modes: **Timer on Stage** (full-screen timer), **Mirror to Stage** (mirrors Audience output), **Clear Timer**, and **Flash** (amber alert ring).
  - Quick Stage Message bar with **White / Green / Red** text color swatches, **Bold**, **AA** (uppercase), **Full Screen** toggle, **Show / Hide**, and **Flash**.
- **Timers (`Stage` workspace & `Timers` dock tab):**
  - **Stage (Agenda) Timers** (starter timers: *Welcome*, *Worship Set*, *Sermon*, *Closing*) supporting speaker, notes, single-active-timer enforcement, `Auto` handoff at `00:00`, up/down reordering, `-1m` / `Prev` / `Start-Pause` / `Next` / `+1m` / `Reset`, `LEFT` / `NOW` / `ENDS` readouts, and red `-MM:SS` overtime display.
  - **General Timers** (starter timers: *Pre-Service*, *Offering*) running independently in parallel with `Start/Pause`, `-1m`, `+1m`, and `Reset`.
- **Messages (`Messages` workspace):**
  - Saved reusable messages (starters: *Welcome*, *Service Starting*) with custom `{{Name}}` variables (starters: `{{ChurchName}}`, `{{WifiName}}`) and insert-at-cursor plain-text chips (`{{clock}}`, `{{clock12}}`, `{{clock24}}`, `{{agenda:any}}`, `{{agenda:<name>}}`, `{{timer:<name>}}`).
  - Position (`Top`, `Center`, `Bottom`), Auto-Dismiss (`Manual`, `5s`–`60s`), colors/opacity/scale, target categories (`AUDIENCE`, `STREAM`, `STAGE`), **Show**, **Flash**, **Hide**, and **Clear Active**.
- **Props (`Props` dock tab):**
  - Persistent overlays above slides and media (starters: *Welcome Banner*, *Live Clock Bug*) with positioning (`Top Left`, `Top Right`, `Bottom Left`, `Bottom Right`, `Center`, `Bottom Bar`), token interpolation, colors/opacity, `Auto-Clear` timers, target categories, live toggle, and inline editor.
- **Audience Looks & A–D Quick Buttons (Top Bar & `LooksModal`):**
  - Starter Looks mapped to **A–D** quick-access buttons: **A** `Default`, **B** `Words only`, **C** `Media only`, **D** `Stage Focus`.
  - Custom Looks editor with layer toggles (`Media`, `Lyrics`, `Messages`, `Props`, `Chords`), optional template override, and A–D slot assignment.
- **Actions (`Actions` dock tab & `ActionEditorModal`):**
  - Colored one-click macro buttons chaining up to 12 step types (`apply-look`, `show-message`, `clear-messages`, `show-prop`, `clear-props`, `start-agenda-timer`, `start-general-timer`, `clear-stage-timer`, `set-stage-mode`, `clear-lyrics`, `clear-media`, `clear-all`), seeded with *Clear Everything* and *Pre-Service Welcome*.
- **Display Test Patterns (`Display` → `Test Patterns…`):**
  - 11 built-in calibration patterns (`Blend Grid`, `Color Bars`, `Gradients`, `Solid White`, `Solid Black`, `Solid Red`, `Solid Green`, `Solid Blue`, `Checkerboard`, `Focus Chart`, `Radar Sweep`) with output ID badges, assignable per output or across `All Outputs`.
- **Right Output Rail Integrations:**
  - Updated vertical **Clear strip** (`Lyric`, `Media`, `Msg`, `Props`, `Open`/`Focus`, `Clear`) and 4-tab bottom dock (`Live`, `Timers`, `Props`, `Actions`).
- **Persistence & iPad Compatibility:**
  - Atomic persistence in `<library>/stage-studio.json` with strict validation, automatic fresh-library seeding, and inclusion in rolling backups and ZIP export/import.
  - Optimized iPad Chord View SSE broadcasts so 1-second timer ticks do not cause unnecessary DOM re-renders on connected iPads, and ensured Scripture `songId: null` states work cleanly with Sync toggle / Back to Live.

---

## [v0.4.0] — Phase 4: Slide Templates, Media Library & Transitions

### Added
- **Slide Templates (`Templates` editor):**
  - 5 built-in templates (`Classic Dark`, `Sanctuary Gold`, `Clean Lower Band`, `High-Contrast Bold`, `Calm Editorial`) plus custom template creation/duplication.
  - Inspector controls for font family, scale, weight, text case, line height, letter spacing, primary/secondary/reference colors, alignment, safe-area padding, outline, shadow, translucent background plate, and **Stacked / Separate** bilingual layouts with 1- or 2-language live preview.
- **Media Tray & Media Inspector:**
  - Collapsible bottom `Media` tray with built-in dark studio gradients, local image/video import into `<library>/media/` via custom `cdmedia://` protocol, smart bins (`All Media`, `Gradients`, `Images`, `Videos`), custom Media Playlists, card size slider, and `Clean Up Unlinked Media`.
  - **Media Inspector** modal for scaling (`Cover`, `Contain`, `Fill`, `Blur`), playback behavior (`Loop`, `Stop`, `Next`), volume/mute, playback rate, trim start/end, and cue bookmarks.
- **Transitions System:**
  - 9 presets (`Cut`, `Fade`, `Fade Through Black`, `Slide Left`, `Slide Right`, `Slide Up`, `Slide Down`, `Zoom`, `Dissolve`) with duration (`100–2000 ms`), easing, saved Favorites, independent Lyric vs Media defaults, and per-song overrides.

---

## [v0.3.0] — Phase 3: Bible Search, Multi-Language Scripture & Licence-Checked Import

### Added
- **Scripture Workspace (`Scripture` tab):**
  - Fast reference lookup (e.g., `John 3:16`, `Romans 2:11-15`), **Browse (`Ctrl+F` / `Cmd+F`)** book/chapter/verse picker, and keyword search.
  - Collapsible passage cards with adjacent-verse adding, **Join with next verse**, **Split**, **Remove**, and **Add to Playlist**.
- **Multi-Language Synchronization:**
  - Linked multi-language verse rendering controlled per output (`Audience`, `Stream`, `Stage`) from the left rail.
- **Bible Importer & Starter Sample:**
  - Seeded public-domain KJV starter sample in `<library>/bibles/`.
  - Licence-checked importer supporting **Zefania XML**, **OSIS XML**, **Beblia XML**, **OpenSong XML**, **USX / USFM**, and **ChurchDesk JSON**.

---

## [v0.2.0] — Phase 2: iPad Chord View (Option C Offline Mode)

### Added
- **Local Wi-Fi Server & Security:**
  - Built-in read-only HTTP + Server-Sent Events (SSE) server with LAN IP detection, scannable **QR code**, random-salt `scrypt` hashed 4–8 digit **PIN**, per-IP rate limiting, and strict security headers.
- **iPad Safari Web App (`electron/web/`):**
  - **Sync ON** (follows live slide/section automatically) and **Sync OFF** (free song browsing with one-tap **Back to Live**).
  - Per-iPad local transpose (`-12..+12`), text size, show/hide chords, and language selector saved in browser storage without altering desktop `.cho` files.
  - Installable Home Screen PWA + Service Worker caching + Wi-Fi drop auto-reconnect.
- **Option C Emergency Exports:**
  - One-tap **Printable Chord PDF** export and self-contained **Offline HTML Songbook** export (full Tamil, Malayalam, and Hindi script fidelity with zero external URLs).

---

## [v0.1.0] — Phase 1: Core Desktop Presenter

### Added
- **Cross-Platform Electron + React + TypeScript Foundation:**
  - Dark studio 4-zone console (`Show`, `Library & Playlists`, `Left Rail`, `Right Output Rail`) for **Windows** and **Mac**.
  - English-only default output configuration (`Audience`, `Stream`, `Stage`) with optional per-output language toggles and bundled offline **Noto Sans** fonts for **English, Tamil, Malayalam, and Hindi**.
- **ChordPro `.cho` Library & Search:**
  - Human-readable UTF-8 `.cho` storage with fixed section IDs (`v1`, `c1`, etc.), linked translations, 4 seeded public-domain multilingual hymns, 19 default section groups, song arrangement order, private notes, and **Quick Import** auto-splitter.
  - Rebuildable search index (`cache/search-index.json`) plus safe browser **Web Search** fallback.
- **Playlists, 4+ Displays & Backups:**
  - Playlist creation and service running orders, **Display Output Manager** for 4+ physical screens or resizable preview windows with **Identify Screens**, rolling `.zip` backups, and full library ZIP export/import with atomic file writes.
