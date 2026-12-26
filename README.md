# ChurchDesk

**ChurchDesk** is a personal, offline-first church presentation desktop app for **Windows and Mac**. It is built for one local operator with no accounts, no subscriptions, no internet requirement during a service, and no watermarks.

Your songs, playlists, Bible files, media, slide templates, and stage settings stay in a plain folder on your computer that you can open, copy, and back up anytime.

---

## Table of Contents

1. [What You Need Before Starting](#1-what-you-need-before-starting)
2. [Setup & Running (Windows and Mac)](#2-setup--running-windows-and-mac)
3. [Where Your Files Live (Library Folder Layout)](#3-where-your-files-live-library-folder-layout)
4. [Quick Tour of the Console](#4-quick-tour-of-the-console)
5. [Songs, ChordPro & Multi-Language Lyrics](#5-songs-chordpro--multi-language-lyrics)
6. [4+ Screens & Display Manager](#6-4-screens--display-manager)
7. [iPad Chord View (Option C Offline Mode)](#7-ipad-chord-view-option-c-offline-mode)
8. [Scripture & Bible Import](#8-scripture--bible-import)
9. [Slide Templates, Media & Transitions](#9-slide-templates-media--transitions)
10. [Phase 5 Studio Tools: Stage, Timers, Messages, Props, Looks, Actions & Test Patterns](#10-phase-5-studio-tools-stage-timers-messages-props-looks-actions--test-patterns)
11. [Phase 6 Broadcast & Audio: Lower Thirds, OBS Browser Source, NDI Readiness, Music Player & Audio Routing](#11-phase-6-broadcast--audio-lower-thirds-obs-browser-source-ndi-readiness-music-player--audio-routing)
12. [Phase 7 Pro Tools & AI: Presentations, ProPresenter Import, Phone Remote, MCP Server, Video Studio & Shortcuts](#12-phase-7-pro-tools--ai-presentations-propresenter-import-phone-remote-mcp-server-video-studio--shortcuts)
13. [Phase 8 Packaging, First-Run Tour & FFmpeg / LibreOffice Bridges](#13-phase-8-packaging-first-run-tour--ffmpeg--libreoffice-bridges)
14. [Backups & Moving to Another Computer](#14-backups--moving-to-another-computer)
15. [Troubleshooting & Safety Notes](#15-troubleshooting--safety-notes)

---

## 1. What You Need Before Starting

- **Windows 10/11** or **macOS**
- **Node.js** (version 20 or newer, which includes `npm`)
- Everything else is installed locally inside this folder — no online account or cloud sign-in is needed.

---

## 2. Setup & Running (Windows and Mac)

Open a terminal (**PowerShell** or **Command Prompt** on Windows, or **Terminal** on Mac) inside the project folder and run:

1. **Install the app's local packages** (only needed the first time):
   ```bash
   npm install
   ```

2. **Build the app**:
   ```bash
   npm run build
   ```

3. **Start ChurchDesk**:
   ```bash
   npm start
   ```
   *(On Mac or Windows, `npm start` builds the latest files and opens the ChurchDesk desktop window.)*

### Useful Checks (Optional)
- **Run automated checks & tests:** `npm test`
- **Check TypeScript types:** `npm run typecheck`

### First Launch Notes for Windows & Mac
- **Library location:** On first launch, ChurchDesk automatically creates a folder called `ChurchDesk Library` inside your **Documents** folder and seeds 4 starter hymns, a public-domain starter Bible sample, default templates, built-in gradient backgrounds, and starter Stage/Timers/Messages/Props/Looks/Actions.
- **Switching folders:** Open **Settings → Library & Backups** to open your library folder or pick a different folder (for example, a synced folder or external drive).
- **Firewall prompt (iPad Chord View):** The first time you start the **iPad Chords** Wi-Fi server, Windows Defender Firewall or macOS Firewall may ask whether to allow ChurchDesk to accept local network connections. Allow access on your **Private / Church Wi-Fi** network so iPads on the same Wi-Fi can connect.

---

## 3. Where Your Files Live (Library Folder Layout)

Inside your chosen library folder (by default `Documents/ChurchDesk Library`):

| Path | What It Stores |
| --- | --- |
| `songs/*.cho` | One readable UTF-8 **ChordPro** text file per song, including lyrics, inline chords, fixed section IDs, and linked translations. |
| `playlists/*.json` | Saved Sunday service running orders (songs and Scripture passages). |
| `bibles/*.json` | Starter sample Bible plus any licensed Bible translations you import. |
| `media/` | Your imported background images and videos (`.png`, `.jpg`, `.jpeg`, `.webp`, `.gif`, `.mp4`, `.webm`, `.mov`, `.m4v`). |
| `media-library.json` | Metadata for your media items (scaling, loop/playback mode, volume, trim points, cue bookmarks) and media playlists. |
| `audio/` | Your imported background music and audio files (`.mp3`, `.wav`, `.m4a`, `.aac`, `.ogg`, `.flac`), served via `cdaudio://`. |
| `audio-library.json` | Metadata for your audio tracks (trim in/out, per-track volume, duration) and audio playlists. |
| `templates.json` | Custom slide templates you create or duplicate alongside the 5 built-in templates. |
| `presentations.json` | Presentation slide decks created natively or imported from `.pptx`, `.odp`, or `.pdf`. |
| `stage-studio.json` | Your Phase 5 studio setup: Stage Display settings, Agenda & General timers, Messages, custom `{{Variables}}`, Props, Audience Looks (A–D), and Actions. |
| `settings.json` | Display output assignments, language packs, song section groups, transition defaults, iPad server port, hashed iPad PIN, Lower Third styling, Speaker Cards, Stream Server config, and Audio routing settings. |
| `backups/` | Rolling automatic timestamped `.zip` backups (plus manual backups you create). |
| `cache/search-index.json` | Rebuildable song search index. Safe to delete anytime — click **Rebuild Index** in Settings with zero data loss. |

---

## 4. Quick Tour of the Console

ChurchDesk uses a 4-zone dark studio console:

1. **Top Bar:**
   - Workspace tabs: **Show**, **Scripture**, **Messages**, **Stage**, and **Broadcast**.
   - Quick song tools: **Import** (Quick Import splitter), **New Song**, and **Templates**.
   - **Audience Looks** dropdown + **A / B / C / D** instant recall buttons.
   - **iPad Chords**, **Display** (screen count badge), and **Settings**.
2. **Far-Left Rail (collapsible):**
   - In **Show** mode: toggle which song languages appear on each output (`Audience`, `Stream`, `Stage`).
   - In **Scripture** mode: pick your browse language, primary Bible version, **Import Bible…**, and per-output Bible language toggles.
   - Bottom shortcuts for **Audience**, **Stream**, **Stage**, **Display**, and **Settings**.
3. **Center Workspace + Bottom Media Tray:**
   - In **Show** and **Scripture**, a resizable **Library & Playlists** sidebar sits beside the slide/verse grid, with a collapsible **Media** tray below.
   - In **Messages**, **Stage**, and **Broadcast**, the center pane expands to give full room for message editing, stage preview, timers, lower-third styling, OBS links, and NDI checks.
4. **Right Output Rail:**
   - Top **blanking pills** (`Audience`, `Stream`, `Stage`, plus any extra screens) with colored status dots.
   - **Live mini preview canvas** with output tabs underneath (switching to `Stream` previews active lower thirds and speaker cards).
   - Vertical **Clear strip**: `Lyric`, `Media`, `Audio`, `Msg`, `Props`, `Open` / `Focus` (opens a separate resizable preview window), and `Clear` (clears everything, fades out audio, hides speaker cards, and blanks outputs).
   - **5-tab bottom dock**: **Live** (Prev/Next slide), **Music** (docked music player & playlists), **Timers**, **Props**, and **Actions**.

### Helpful Keyboard Shortcuts
When you are not typing in a text box and no popup dialog is open:
- **Next slide:** `Right Arrow`, `Down Arrow`, or `Space`
- **Previous slide:** `Left Arrow` or `Up Arrow`
- **Clear lyrics/verse:** `Escape`
- **Browse Bible (in Scripture mode):** `Ctrl + F` (Windows) or `Cmd + F` (Mac)

---

## 5. Songs, ChordPro & Multi-Language Lyrics

### Searching & Adding Songs
- Use the **Search songs** box in the left sidebar to search by title, alternate title, or any lyric word.
- If a song is not in your library, click the **Web Search** button next to the search bar to open a standard search in your web browser, then copy the lyrics and click **Import** to open the **Quick Import** splitter.
- **Quick Import** automatically splits pasted lyrics into sections (`Verse 1`, `Chorus`, `Bridge`, etc.) while letting you edit every label, chord, and line before saving.

### ChordPro `.cho` Files & Multi-Language Sync
- Every song is saved as a plain UTF-8 `.cho` file using fixed section IDs (for example `id=v1`, `id=c1`).
- Translations (`ta` Tamil, `ml` Malayalam, `hi` Hindi, or custom language packs from **Settings → Languages & Fonts**) link directly to the **same section ID**.
- Advancing one slide moves all active languages together in sync.
- **English-only default outputs:** By default, `Audience`, `Stream`, and `Stage` show English (`en`) only. Whenever you want bilingual or multilingual slides, click a language toggle in the far-left rail for that specific output.
- Bundled offline **Noto Sans**, **Noto Sans Tamil**, **Noto Sans Malayalam**, and **Noto Sans Devanagari** fonts ensure Tamil, Malayalam, and Hindi scripts render cleanly on both Windows and Mac without needing external fonts installed.

### Song Sections, Arrangement & Playlists
- Click any slide card to send it live (click it again to clear).
- Use **Song Order**, **Song Notes**, **Transition** override, and **Edit** in the song header.
- Customize up to **19 default section groups** (colors and labels) in **Settings → Groups**.
- Build Sunday running orders under **Playlists** in the sidebar and reorder or step through songs and Scripture passages smoothly.

---

## 6. 4+ Screens & Display Manager

Open **Display** from the top bar or left rail to configure **4 or more screens**:

- Default outputs: **Audience** (`AUDIENCE`), **Stream** (`STREAM`), and **Stage** (`STAGE`).
- Click **+ Add** inside the Display Output Manager to add as many extra Audience, Stream, or Stage screens as your computer supports (such as an Overflow projector or Lobby TV).
- Assign each output to a physical monitor, click **Identify Screens** to flash screen numbers on every connected monitor, or click **Preview Window** to open a resizable test window on a single laptop.
- Per output, configure **Enable**, **Chords**, **Font Scale**, **Text Alignment**, **Background Color**, **Template**, and **Languages**.

---

## 7. iPad Chord View (Option C Offline Mode)

Click **iPad Chords** in the top bar to share read-only chord sheets with musicians over your local church Wi-Fi (no internet required):

1. **PIN Protection:** Set a 4–8 digit PIN or click **Generate PIN**. PINs are stored hashed with rate-limiting against guessing.
2. **Connect on iPad:** Click **Start Server**, then scan the **QR code** (or type the local address) in iPad Safari and enter the PIN.
3. **Sync ON / OFF:**
   - **Sync ON:** Automatically follows the live song/Scripture slide and highlights the active section.
   - **Sync OFF:** Musicians can browse any song in the library or scroll freely without affecting the main screen, then tap **Back to Live** to jump back.
4. **Per-iPad Controls:** Each musician can adjust **Transpose** (`-12` to `+12`), **Text Size**, **Show/Hide Chords**, and **Language** locally on their own iPad.
5. **Strict Read-Only Safety:** The iPad cannot advance slides, clear outputs, or change desktop settings.
6. **Option C Offline Fallback:**
   - **Home Screen PWA:** Tap **Share → Add to Home Screen** in iPad Safari and tap **Refresh Offline Copy** to cache songs for Wi-Fi drops.
   - **One-Tap Exports:** Export a **Printable Chord PDF** *(best for English/Latin text; see note below)* or a self-contained **Offline HTML Songbook** file (full Tamil, Malayalam, and Hindi script fidelity, zero internet needed) for Apple Books or Files.
   - *Note on Printable PDF:* The built-in PDF generator handles English/Latin chord sheets cleanly, while Tamil, Malayalam, and Hindi lines are omitted from the PDF with a warning — use the **Offline HTML Songbook** or live **iPad Chord View** when you need Indic scripts.

---

## 8. Scripture & Bible Import

Switch to the **Scripture** tab in the top bar:

- **Reference Lookup:** Type references like `John 3:16` or `Romans 2:11-15` and press **Add**.
- **Browse (`Ctrl+F` / `Cmd+F`):** Pick Book → Chapter → Verse range or **Whole Chapter**.
- **Keyword Search:** Search words across your installed Bible translation.
- **Passage Cards:** Expand/collapse passages, **Add adjacent verses** before or after a card, **Join with next verse**, **Split**, **Remove**, or **Add to Playlist**.
- **Synced Multi-Language Verses:** A single passage stays synchronized across installed languages; toggle which languages appear on `Audience`, `Stream`, and `Stage` in the left rail.
- **Import Bibles:** Click **Import Bible…** to import **Zefania XML**, **OSIS XML**, **Beblia XML**, **OpenSong XML**, **USX / USFM**, or **ChurchDesk JSON** files. ChurchDesk asks you to confirm that you hold the right/licence to use the file locally before importing.

---

## 9. Slide Templates, Media & Transitions

### Slide Templates
Click **Templates** in the top bar to open the Template Editor:
- **5 Built-in Templates:** `Classic Dark`, `Sanctuary Gold`, `Clean Lower Band`, `High-Contrast Bold`, and `Calm Editorial`.
- Duplicate or create custom templates with live **1-language** or **2-language** preview.
- Customize font family, size scale, weight, text case, line height, letter spacing, primary/secondary/reference colors, horizontal/vertical alignment, safe-area padding, outline, drop shadow, translucent background plate, and **Stacked** vs **Separate** bilingual layouts.

### Media Tray & Media Inspector
Expand the **Media** tray at the bottom of `Show` or `Scripture`:
- Includes built-in dark studio **Gradients** plus **Images** and **Videos** you import from your computer.
- Smart bins (`All Media`, `Gradients`, `Images`, `Videos`) and custom **Media Playlists**.
- Click any item to send it as a live background behind your lyrics/Scripture (click again or press **Media** in the Clear strip to clear only the background).
- Click the **Inspect** icon on any media card to open the **Media Inspector**: adjust **Scaling** (`Cover`, `Contain`, `Fill`, `Blur`), **Playback** (`Loop`, `Stop`, `Next` in playlist), **Volume / Mute**, **Playback Rate**, **Trim Start/End**, and **Cue Bookmarks**.
- **Clean Up Unlinked Media** safely removes leftover unused files in `media/`.

### Transitions
- Set separate default transitions for **Lyrics** and **Media** (9 presets: `Cut`, `Fade`, `Fade Through Black`, `Slide Left`, `Slide Right`, `Slide Up`, `Slide Down`, `Zoom`, `Dissolve`), custom duration (`100–2000 ms`), easing, and saved **Favorites**.
- Override transitions per **Song** or per **Media** change without changing your global defaults.

---

## 10. Phase 5 Studio Tools: Stage, Timers, Messages, Props, Looks, Actions & Test Patterns

### Stage Display (`Stage` Tab)
Designed for a confidence monitor facing the worship team and speaker:
- **Stage Dashboard Preview:** Shows **Current Slide** (with chords when **Show Chords on Stage** is checked), **Next Slide**, live **Clock**, active **Agenda** timer, and private **Stage Message**.
- **Top Mode Buttons:**
  - **Timer on Stage:** Switches the Stage screen to a large full-screen countdown of the active Agenda timer.
  - **Mirror to Stage:** Mirrors the Audience look and overlays on the Stage screen.
  - **Clear Timer:** Pauses any running Agenda timer and returns Stage to the normal Dashboard.
  - **Flash:** Triggers a high-visibility amber flash ring around the Stage screen to catch the team's attention.
- **Quick Stage Message Bar:** Send private notes to the stage (e.g., *"Wrap up in 2 min"*), pick **White / Green / Red** text, toggle **Bold**, **AA** (all caps), and **Full Screen**, then click **Show** / **Hide** or **Flash**.

### Timers (`Stage` Tab & Right Dock → `Timers`)
ChurchDesk includes two timer types:
1. **Stage (Agenda) Timers** (starter timers: `Welcome`, `Worship Set`, `Sermon`, `Closing`):
   - Only **one** Agenda timer runs at a time; starting or stepping to another pauses/stops the previous one.
   - Supports **Speaker**, **Notes**, **Auto** (automatically starts the next agenda timer at `00:00`), and **Up/Down reordering**.
   - Live transport bar: **`-1m`**, **Prev**, **Start / Pause**, **Next**, **`+1m`**, and **Reset**, plus **`LEFT`**, **`NOW`**, and **`ENDS`** readouts.
   - Overtime displays in red as `-MM:SS`.
2. **General Timers** (starter timers: `Pre-Service`, `Offering`):
   - Multiple independent countdowns can run at the same time in parallel.
   - Each row includes **Start / Pause**, **`-1m`**, **`+1m`**, and **Reset**.
   - Any timer can be embedded inside Messages and Props using `{{timer:Name}}`.

### Messages (`Messages` Tab)
Show live banners and alerts on `Audience`, `Stream`, and/or `Stage`:
- **Starter Messages & Variables:** Includes `Welcome` and `Service Starting`, plus custom variables `{{ChurchName}}` and `{{WifiName}}`.
- **Insert-at-Cursor Variable Chips:** Click any chip to insert live plain-text tokens:
  - `{{clock}}` / `{{clock12}}` / `{{clock24}}`
  - `{{agenda:any}}` (name of active agenda timer) or `{{agenda:Timer Name}}` (countdown)
  - `{{timer:Timer Name}}` (General or Agenda countdown)
  - Custom `{{Name}}` variables you define
- Configure **Position** (`Top`, `Center`, `Bottom`), **Auto-Dismiss** (`Manual`, `5s`, `8s`, `10s`, `15s`, `30s`, `60s`), text/background colors, opacity, font scale, and target outputs (`AUDIENCE`, `STREAM`, `STAGE`).
- Use **Show**, **Flash** (brief timed alert), **Hide**, or **Clear Active**.

### Props (Right Dock → `Props`)
Persistent overlays that stay above slides and background media (such as welcome badges, corner logos/text, or live clock bugs):
- Starter props: `Welcome Banner` and `Live Clock Bug`.
- Toggle any Prop live/off in one click, or click **New** / **Edit** to configure text (with `{{clock12}}` / `{{Name}}` tokens), **Position** (`Top Left`, `Top Right`, `Bottom Left`, `Bottom Right`, `Center`, `Bottom Bar`), colors, opacity, **Auto-Clear** (`Manual`, `5s`, `10s`, `15s`, `30s`, `60s`), and target categories (`AUDIENCE`, `STREAM`, `STAGE`).

### Audience Looks & A–D Quick Buttons (Top Bar)
Control which layers appear live without changing your song or media selection:
- **4 Starter Looks mapped to A–D:**
  - **A — `Default`:** Media + Lyrics + Messages + Props (no chords on audience)
  - **B — `Words only`:** Lyrics only (hides background media, messages, and props)
  - **C — `Media only`:** Background media only (hides lyrics, messages, and props)
  - **D — `Stage Focus`:** Lyrics + Inline Chords (hides media, messages, and props)
- Open **Edit Looks…** from the Looks dropdown to create custom Looks, assign an optional template override, or remap which Look sits on buttons **A**, **B**, **C**, and **D**.

### Actions (Right Dock → `Actions`)
Colored one-click automation buttons that chain multiple steps together:
- Starter actions: **Clear Everything** and **Pre-Service Welcome** (applies `Default` Look, shows `Welcome Banner` prop, shows `Welcome` message, and starts `Pre-Service` timer).
- Click **New** or the **Edit** pencil on any Action to chain any of 12 step types:
  - Apply Audience Look, Show Message, Clear Messages, Show Prop, Clear Props, Start Agenda Timer, Start General Timer, Clear/Pause Stage Timer, Set Stage Mode, Clear Lyrics, Clear Background Media, Clear Everything.

### Display Test Patterns (`Display` → `Test Patterns…`)
Built-in calibration patterns with no external media required:
- Choose **All Outputs** or a specific screen (`Audience`, `Stream`, `Stage`, etc.) and select from **11 patterns**:
  - `Blend Grid`, `Color Bars`, `Gradients`, `Solid White`, `Solid Black`, `Solid Red`, `Solid Green`, `Solid Blue`, `Checkerboard`, `Focus Chart`, `Radar Sweep`.
- Each pattern displays the target **Output ID badge** and sits above slides, media, messages, and props until hidden.

### Right Output Rail Clear Strip & Dock Tabs
- **Clear Strip:**
  - **Lyric:** Clears live song/Scripture text (`Escape`)
  - **Media:** Clears background image/video/gradient
  - **Msg:** Clears active Messages
  - **Props:** Clears active Props
  - **Open / Focus:** Opens or brings forward a separate resizable preview window
  - **Clear:** Clears lyrics, media, active messages, active props, and blanks outputs
- **Bottom Dock Tabs:** Switch quickly between **Live**, **Music**, **Timers**, **Props**, and **Actions**.

---

## 11. Phase 6 Broadcast & Audio: Lower Thirds, OBS Browser Source, NDI Readiness, Music Player & Audio Routing

### Broadcast Lower Thirds & Speaker Cards (`Broadcast` Tab)
Switch to the **Broadcast** workspace in the top bar:
- **Live Transparent Preview:** Preview your lower-third overlay over a transparent checkerboard grid or dark frame using your **Live Output**, a **Sample Song**, or **Sample Scripture**.
- **5 Band Styles & Safe-Area Controls:** Pick `Clean Bar`, `Glass Pill`, `Accent Left`, `Solid Strip`, or `Minimal Shadow`, choose placement (`Bottom Center`, `Bottom Left`, `Bottom Right`, `Bottom Full Width`), and tune **Bottom Margin**, **Side Margin**, **Font Scale**, **Text Alignment**, **Max Lines per Language**, **Transition** (`Fade`, `Cut`, `Slide Up`), **Show Reference**, **Show Chords**, **Plate Opacity/Radius/Blur**, and colors.
- **Independent Stream Languages:** Stream defaults to single-language **English (`en`)** and stays synchronized between the **Stream** (`STR`) column in the left rail and the **Broadcast** language toggles without affecting **Audience** or **Stage**.
- **Saved Speaker Name Cards:** Create reusable speaker plates (Title, Role/Subtitle, Accent Color, and **Manual** or timed **Auto-Dismiss** `5s`–`60s`) and toggle them live in one click.

### Transparent OBS / vMix / Ecamm Browser Source (`/lower3rd` & `/stream`)
Open **Broadcast → Stream Links (OBS / vMix / Ecamm)**:
- **Dedicated Local Server:** Runs on `127.0.0.1:41710` by default (configurable host & port) independently from the iPad Chord View server, with live viewer count tracking via Server-Sent Events (SSE).
- **Native Transparency & Offline Noto Fonts:** Both `/lower3rd` and `/stream` render with a true `rgba(0, 0, 0, 0)` transparent background (no green screen or chroma key needed) and serve ChurchDesk's bundled offline Noto Sans fonts (`Noto Sans`, `Noto Sans Tamil`, `Noto Sans Malayalam`, `Noto Sans Devanagari`).
- **Token Security & Optional Loopback Toggle:** By default, all Stream endpoints require `?token=...` (or `Authorization: Bearer ...`), and **Refresh Stream Token** immediately rotates the token and disconnects old sessions. An optional **Allow local-only read-only access without token** toggle permits `127.0.0.1` / `::1` loopback viewers on the same computer to connect without `?token=` while still blocking unauthenticated LAN requests. Stream routes are strictly read-only and never expose desktop controls, `ipadPinHash`, or `streamToken`.

### Honest Cross-Platform NDI Readiness (`Broadcast → NDI Status & Readiness`)
- Inspects standard read-only **Windows** (`NDI 6/5/4 Runtime`, `NDI 6 Tools`, `NDI_RUNTIME_DIR_V*`) and **macOS** (`/Library/NDI SDK for Apple/lib/macOS/libndi.dylib`, `/usr/local/lib/libndi.dylib`, `/opt/homebrew/lib/libndi.dylib`, `/Library/Application Support/NewTek/NDI/libndi.dylib`) paths and displays an honest **Installed** / **Not Installed** badge, detected path/version, and inspected path list.
- ChurchDesk never downloads or installs external NDI runtimes automatically and does not include a native NDI sender bridge in `v0.6.0` (on macOS, Syphon notes are shown alongside NDI; for immediate live streaming, use the `/lower3rd` Browser Source).

### Docked Music Player & Playlists (`Right Rail → Music` Tab)
- **Audio Library & Playlists:** Import `.mp3`, `.wav`, `.m4a`, `.aac`, `.ogg`, or `.flac` files via **Add Files…** or drag-and-drop into the Music dock (validated by magic bytes and served via `cdaudio://`). Create, rename, delete, and reorder custom playlists with live track counts and total durations.
- **Smooth Dual-Deck Playback:** Supports **Play/Pause**, **Prev/Next**, scrub bar, **Shuffle**, **Next / Loop / Stop** modes, adjustable **Fade** (`0–5000 ms`) crossfade/fade-out, per-track **Trim In / Trim Out** & track volume, and **Duck** (smoothly attenuates music when a speaker talks).
- **Clear Strip Integration:** Click **Audio** in the vertical Clear strip (or **Clear** to clear everything) to smoothly fade out and stop background music.

### Audio Output Routing (`Settings → Audio`)
- **Output Channel Configuration:** Select **2**, **4**, **8**, or **16** channels (clamped safely to your audio interface's hardware `maxChannelCount`).
- **Per-Output Device Routing:** Independently choose output devices for **Background Music (Music Dock)**, **Video / Media Slide**, and **Preview / Inspector** via `setSinkId()` (with automatic fallback to the OS default output if unsupported).
- **Master Gain, Alignment Delay & Ducking:** Adjust **Master Level** (`-60 dB` to `+6 dB` with `0 dB` reset), **Audio Delay** (`0–500 ms` for lip-sync alignment), and **Speaker Ducking** target attenuation (`5%–80%`).

---

## 12. Phase 7 Pro Tools & AI: Presentations, ProPresenter Import, Phone Remote, MCP Server, Video Studio & Shortcuts

### Presentations Workspace (`Decks` Tab)
- Built-in templates (*Sunday Welcome Pack*, *Sermon Outline*, *Tithes & Offering*, *Blank Deck*).
- Add, duplicate, delete, and reorder slides, write private speaker notes, customize slide background/text colors, toggle **Loop slides**, and control **Show on stream** per deck or per slide.
- Import **PowerPoint (`.pptx`)**, **OpenDocument (`.odp`)**, and **PDF (`.pdf`)** files safely: text, speaker notes, and PDF page metadata are extracted locally with zip-slip/size guards (and if LibreOffice + Poppler `pdftoppm` are installed, slides are also rasterized to PNG images!).

### ProPresenter Song Import (`Libraries` Upload Button)
- Supports **`.pro6` XML** (with base64 RTF decoding), **JSON `.pro`**, **`.proBundle` ZIP archives**, and best-effort RTF scanning for binary ProPresenter 7 `.pro` files.
- Previews extracted sections and **deduplicates repeated lyric slides** before adding songs to your library. Themes, media, Looks, Props, and Actions are not imported.

### Phone Remote Control (Top Bar → `Remote`)
- Operator mobile web controller served on local Wi-Fi (default port `41702`) — **completely separate** from the read-only iPad Chord View (separate hashed `remotePinHash`, rate limiter, `cd_remote_session` `HttpOnly; SameSite=Strict` cookie, and cross-origin `Origin` defense).
- Large touch controls: Prev/Next slide, Jump to Slide, Blank Audience/Stream/Stage, Clear Lyrics/All, Recall Looks A–D, Stage Timer (`Start/Pause`, `-1m`, `+1m`, `Reset`), quick Stage Message, and Playlist item switching.

### Local Opt-In MCP Server (`Settings → Agents (MCP)`)
- **Off by default.** Binds strictly to `127.0.0.1:41703`, blocks any browser `Origin` header (anti-DNS-rebinding/CSRF), and requires a rotatable bearer token checked with `crypto.timingSafeEqual`.
- Exposes **content-only** tools (`list_songs`, `get_song`, `create_song`, `update_song`, `list_playlists`, `create_or_update_playlist`, `list_presentations`, `create_or_update_presentation`, `list_templates`, `list_media`, `list_looks`) plus a live activity log and ready copy-paste snippets for **Claude Code**, **Codex CLI**, and **Gemini CLI**.
- **Hard safety boundary:** AI agents cannot go live, advance slides, blank/clear outputs, trigger Actions, change PINs/tokens, or read arbitrary disk paths.

### Background Video Maker (`Studio` Icon / `Media Tray → Make Video…`)
- **12 original procedural Canvas 2D seamless-loop looks:** *Dawn Rays*, *Soft Bokeh*, *Slow Clouds*, *Golden Dust*, *Deep Ocean*, *Prism Drift*, *Starfield*, *Aurora Veil*, *Warm Ember*, *Stained Light*, *Minimal Breathing*, and *Geometric Mesh*.
- 6 colourway presets + custom hex stops, loop length (`4–20s`), motion cycles (`1–3×`), resolution presets (`720p` through `4K UHD`, Vertical `9:16`, Square, `4:3`, Ultrawide), and quality presets (`Draft`/`Standard`/`High`).
- Renders locally to `.webm` via `MediaRecorder` and saves directly into your Media Library via magic-byte validation (`MediaService.importBuffer`).

### Custom Keyboard Shortcuts (`Settings → Shortcuts`)
- Click any action to rebind hotkeys for Next/Prev Slide, Clear Lyrics/All, Blank Audience/Stream/Stage (`F1–F3`), Focus Search (`Ctrl+K`), Looks A–D (`Alt+1..4`), and Workspace switching (`Ctrl+1..6`). Includes real-time conflict detection and **Reset Defaults**.

---

## 13. Phase 8 Packaging, First-Run Tour & FFmpeg / LibreOffice Bridges

### First-Run New-User Walkthrough
- On first launch (`onboardingCompleted: false`), ChurchDesk displays a clean, keyboard-accessible **7-step Quick Setup Tour** (`ArrowLeft`/`ArrowRight`, `Escape` to skip) covering the 4-zone console, songs & multi-language search, playlists, 4+ displays, Scripture/Decks/Messages/Stage, iPad/Remote/OBS/Music, and backups.
- Replay it anytime from **Settings → About → Start Welcome Tour**.

### Standalone Desktop Packaging (`electron-builder`)
ChurchDesk includes custom multi-size icons (`build/icon.svg`, `build/icon.png`, `build/icon.ico`) generated with zero extra dependencies (`scripts/generate-icons.mjs`) and cross-platform packaging rules in `electron-builder.yml`:
- **Generate icons:** `npm run build:icons`
- **Build unpacked app folder (fast verification):** `npm run dist:dir` (outputs `release/win-unpacked/ChurchDesk.exe` on Windows)
- **Build Windows Installer (`.exe` NSIS + portable):** `npm run dist:win`
- **Build macOS Installer (`.dmg` + `.zip` for Apple Silicon & Intel):** `npm run dist:mac` *(run on macOS)*
- *Note:* Unsigned personal builds work locally, though Windows SmartScreen or macOS Gatekeeper may show an "unverified developer" prompt on first launch unless you add your own signing certificate.

### Direct Incremental Updates via GitHub (`Settings → Updates`)
- Every push to `main` triggers [`.github/workflows/release.yml`](.github/workflows/release.yml), which verifies `typecheck` + `npm test`, computes a strictly increasing release version (`0.8.<run_number>`), and publishes Windows NSIS + `.blockmap` + `latest.yml` and macOS `.dmg`/`.zip` + `.blockmap` + `latest-mac.yml` directly to **GitHub Releases**.
- Inside installed builds (`ChurchDesk.exe` / `.dmg`), **`electron-updater`** checks automatically on launch (and on demand via **Check for Updates**), downloads **only changed `.blockmap` binary chunks** (auto-download toggleable inside **Settings → Updates**), and enables the gold **`Restart to Install`** button as soon as the update finishes downloading. Clicking **`Restart to Install`** cleanly restarts ChurchDesk into the new version.
- When running from source (`npm start`), the **Updates** tab still checks GitHub Releases read-only and clearly labels Dev Mode rather than faking an in-place binary replacement.

### Optional Local FFmpeg & LibreOffice Bridges
- **FFmpeg (`.webm` → H.264 `.mp4`):** When FFmpeg is installed locally (read-only detection via `PATH` or standard folders), **Video Studio** offers an **Also transcode to universal H.264 `.mp4`** checkbox and **Media Inspector** shows a **Convert to MP4 (FFmpeg)** button for non-MP4 videos. Uses `execFile` with explicit arguments (never shell interpolation).
- **LibreOffice + Poppler (`pdftoppm`):** When installed locally, importing `.pptx`, `.odp`, or `.pdf` in **Decks** automatically renders slide pages to PNG images and stores them via `cdmedia://` behind each slide. Without LibreOffice/Poppler, text and notes extraction still works completely offline.

---

## 14. Backups & Moving to Another Computer

Open **Settings → Library & Backups**:
- **Create Backup Now:** Saves a timestamped `.zip` snapshot inside `backups/` (ChurchDesk keeps up to 10 rolling backups by default).
- **Restore Backup:** Restores songs, playlists, templates, `presentations.json`, media library metadata, `audio-library.json`, and `stage-studio.json` cleanly while preserving local PIN hashes and tokens.
- **Export Library ZIP / Import Library ZIP:** Packages your library (songs, playlists, bibles, media catalog, `presentations.json`, `templates.json`, `audio-library.json`, `stage-studio.json`, and safe settings — **stripping** `ipadPinHash`, `remotePinHash`, `streamToken`, and `mcp.token` and forcing `mcp.enabled: false` on external exports).

---

## 15. Troubleshooting & Safety Notes

- **Stage / Projector screen looks blank:** Check the top status pills (`Audience`, `Stream`, `Stage`) on the right rail — if a dot is amber, that output is blanked (click the pill to unblank it). Also check that your **Audience Look** isn't hiding Lyrics or Media (click **A** for `Default`), and check **Display → Test Patterns…** to confirm no test pattern is still active.
- **iPad or Phone Remote cannot connect:** Make sure your computer and mobile device are on the **same Wi-Fi network** (or phone hotspot), confirm the server shows **Running**, confirm a PIN is set, and allow ChurchDesk through the Windows/Mac firewall prompt on Private networks.
- **Search seems out of date after editing files manually outside ChurchDesk:** Open **Settings → Library & Backups** and click **Rebuild Search Index**.
- **Privacy & offline design:** ChurchDesk stores everything locally on your computer, validates imported ZIPs and media files inside your library folder, renders lyrics/messages as plain text (no unsafe HTML execution), strips secrets from portable exports, and makes no background internet calls.
