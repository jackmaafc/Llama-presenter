# FEATURES.md — Phase 0 Verified Feature Inventory

> [!NOTE]
> **Direct Research Complete (via Chrome DevTools MCP on `llamapresenter.com` only):**
> - Inspected **all 19 official guides** (`/guides/*`), `/pricing`, `/features`, `/desktop-app`, and the homepage.
> - Clicked hands-on through the live **LlamaPresenter Studio Console** (`/studio`): `Show`, `Scripture`, `Presentations`, `Messages`, `Stage`, bottom dock tabs (`Music`, `Timers`, `Props`, `Actions`), `Present` menu, `Display` modal, and `Settings` modal (`Audio`, `Import`, `Fonts`, `Devices`, `Groups`, `Agents`, `Keyboard Shortcuts`).
> - Did **not** modify/delete any saved items, did **not** copy any account emails/session tokens into this repo, and did **not** access any other browser tab or website.
>
> **Status Legend:**
> - **`tried`** — Opened and inspected hands-on inside the live `/studio` console.
> - **`only read about`** — Documented directly in the official `/guides/*`, `/pricing`, or `/desktop-app` pages (e.g., desktop-only features like NDI, Syphon, MCP server, physical displays, Test Patterns, AI Video Studio rendering).
> - **`unclear`** — Exact internal format or behavior not visible from web console or guides (noted explicitly per row).

---

## Confirmed User Setup Decisions

| Setting | Your Choice |
| --- | --- |
| App name | **ChurchDesk** (original branding; dark studio console feel inspired by verified layout tokens) |
| Operating systems | Both **Windows** and **Mac** |
| Connected screens | **4+ screens** (multiple projectors, stage display, livestream feeds) |
| Initial languages | **English, Tamil, Malayalam, Hindi** (+ downloadable expansion packs later) |
| iPad offline mode | **Option C**: Local Wi-Fi (no internet) + installable offline-cached web app (PWA) + one-tap PDF/offline HTML export |
| Scope | Single local user — no accounts, billing, watermarks, or usage limits |
| Git repository target | `https://github.com/jackmaafc/Llama-presenter` (empty, no commits until Phase 0 is approved) |

---

## Verified Reference Visual System (Studio Console)

Inspected directly from `/studio` computed CSS & screenshots:

- **Main workspace background:** `#1E1E1E` (`rgb(30, 30, 30)`), subtle 1px borders `#363636`, elevated active tab pill `#313131`
- **Primary text:** Warm cream `#FDF7E8` (`rgb(253, 247, 232)`)
- **Primary accent:** Warm gold/amber `#FCDF50` (glow `#F5A524`), dark text on accent `#191818`
- **Status & controls:** Green live output dots & play/start buttons, soft red clear-everything (`×`) button and live slide border
- **4-Zone Console Layout:**
  1. **Top bar (48px):** App mark, 5 workspace buttons (`Scripture`, `Show`, `Presentations`, `Messages`, `Stage`), `Looks` dropdown (`Default`, `Words only`, `Media only`, `Edit Looks…`), `AI` button, `Present` menu (Screen/Stream/Stage links).
  2. **Far-left collapsible rail:** Active context controls (Song Languages / Bible Browsing & Audience languages) + bottom links (`Audience`, `Stream`, `Stage`, `Display`, `Settings`).
  3. **Center workspace (resizable splitters):** Active workspace + collapsible `MEDIA` tray docked at the bottom (`Fade`/`Cut`/custom transition, Cards/List, Card size slider `140–320`).
  4. **Right output rail (resizable):** Live output blank toggles (`Audience`, `Stream`, `Stage` with green dots), live preview canvas + `Audience`/`Stream`/`Stage` preview tabs + vertical `Clear` strip (8 buttons: Audio, Messages, Props, Presentation, Lyric/Verse, Media, Camera, Clear Everything), Background/Presentation media transport bar (`-15s`, Play, `+15s`, Markers), and 5 bottom dock tabs (`Music`, `Stage`, `Timers`, `Props`, `Actions`).

---

## Verified Free vs. Pro Limits on LlamaPresenter (`only read about` from `/pricing` & home)

| Item | Free (\$0 forever) | Pro (\$19/mo or \$190/yr, +\$9/mo per extra PC) | Our Personal App |
| --- | --- | --- | --- |
| Watermark on outputs | Yes (desktop app) | None | **None** |
| Simultaneous languages per slide | Up to 2 | Up to 3 | **Unlimited** |
| Saved songs | Up to 15 | Unlimited | **Unlimited** |
| Songs per playlist / playlists | Up to 3 songs / 1 playlist | Unlimited | **Unlimited** |
| Presentations | Up to 5 | Unlimited | **Unlimited** |
| Music tracks / libraries | Up to 5 tracks / 2 libraries | Unlimited | **Unlimited** |
| Messages | Up to 3 | Unlimited | **Unlimited** |
| Open Bible passages / uploaded Bibles | Up to 3 passages / 1 upload | Unlimited | **Unlimited** |
| Custom layouts & custom fonts | Locked (Pro only) | Unlocked | **Unlocked** |
| Extra Audience/Stream/Stage screens | 1 each | Multiple | **Unlimited (4+ screens)** |
| AI Video Studio watermark & 4K | Separate yearly license | Separate yearly license | **None / local** |

---

## Phase 1: Song Storage, Search, Quick Import, Playlists, Projector Output

| Feature | How It Behaves (Verified Details) | Status | Notes |
| --- | --- | --- | --- |
| **Libraries & Playlists sidebar** | Resizable split: `LIBRARIES` above (shows song count + `+` new song), `PLAYLISTS` below (service running orders with item count), item list underneath with edit button per song and filter textbox (`Filter Library`). | `tried` | Verified live in `/studio` `Show` tab. |
| **Song slide grid & header controls** | Header shows song title, `Song order` (arrangement menu), `Add song notes` (private operator notes), `Copyright`, `Pick song transition`, and `Edit`. Cards show slide number, colored section dot + group label menu (`Verse 1`, `Chorus`, etc.), edit icon, and live click-to-present (click again to clear). | `tried` | Verified live on *Be Thou My Vision* in `/studio`. |
| **19 Default Song Groups (hot keys & colors)** | `Verse`, `Verse 1`, `Verse 2`, `Verse 3`, `Verse 4`, `Chorus`, `Chorus 1`, `Chorus 2`, `PreChorus`, `Bridge`, `Bridge 2`, `Tag`, `Intro`, `Interlude`, `Vamp`, `Turnaround`, `Ending`, `Outro`, `Blank` — editable name, hot key, group color, add/restore defaults. | `tried` | Verified live in `Settings → Groups`. |
| **Multi-language song lyrics (synced)** | Add language rows in the left rail; both/all languages live on the **same slide** (single cue advances all languages together). Independently arm each language for Audience, Stage, and Stream/Lower3rd. | `tried` + `only read about` | Verified UI in `Show` rail + Guide 06 (`/guides/multi-language-songs`). Fixed section IDs in `.cho` files are our enhancement. |
| **One-file-per-song storage (ChordPro UTF-8)** | Readable `.cho` file per song in a visible folder, holding title, alternate titles, artist, copyright/licence, key, tempo, sections with **fixed IDs**, section order, lyrics, inline chords, and linked translations by section ID. | `unclear` (ours) | LlamaPresenter uses cloud/browser + `.llama` desktop storage; ChordPro UTF-8 folder is **your explicit requirement**. |
| **Single search box + Web search fallback + Quick Import** | Search library first (title, alt title, any word) using a rebuildable index. If not found, button opens a browser search for the title (no scraping!). Paste lyrics into Quick Import box that auto-splits into Verse/Chorus/Bridge with full manual editing. | `unclear` (ours) | Your explicit requirement; LlamaPresenter supports manual typing + ProPresenter import only. |
| **Library export/import & automatic backups** | Full ZIP export/import of `.cho` library + playlists, plus rolling automatic local backups. | `unclear` (ours) | Your explicit requirement. |
| **Clear strip (8 buttons)** | Dedicated vertical right-rail strip clearing individual layers: `Audio`, `Messages`, `Props`, `Presentation`, `Lyric/Verse`, `Media`, `Camera`, and `Clear everything` (red `×`). Buttons disable cleanly when that layer has nothing live. | `tried` | Verified live in `/studio` right rail. |
| **Live preview & blanking toggles** | Top toggle pills (`Audience`, `Stream`, `Stage`) with green status dots blank an output while keeping what is live; preview tabs switch what the mini canvas shows; `Edit the audience look` pencil opens layout editor. | `tried` | Verified live in `/studio` right rail. |
| **Display output manager (4+ screens)** | Outputs grouped under `AUDIENCE`, `STREAM`, `STAGE` with enable switches, `+` Add output, double-click rename, screen color fill, and 4 tabs: `Signal` (destination, format presets `720p`, `1080p`, `QHD`, `4K UHD`, `4:3`, `Ultrawide`, `Super ultrawide 5120×1440`, `Portrait 1080×1920`, `Custom`, pixel dimensions), `Picture`, `Keystone`, `Transparency`, plus `Placement` layouts (`Full`, `2 × 1`, `2 × 2`, `3 × 1`, `Custom`). | `tried` + `only read about` | Modal verified live in `/studio`; physical display binding is desktop-app-only (Guide 17). |
| **Language & bundled offline fonts** | Settings → Fonts supports bundled offline fonts + adding web fonts. *Important:* LlamaPresenter bundles Latin/Cyrillic/Georgian fonts (**no** built-in Tamil/Malayalam/Hindi). Our app bundles **Noto Sans Tamil, Noto Sans Malayalam, Noto Sans Devanagari** offline + expandable font packs. | `tried` | Verified live in `Settings → Fonts`. |

---

## Phase 2: iPad Chord View (Read-Only + Offline Option C)

| Feature | How It Behaves | Status | Notes |
| --- | --- | --- | --- |
| **Local Wi-Fi web page + QR code + hashed PIN** | Desktop app serves a read-only web page on church Wi-Fi/hotspot. Scan QR code in iPad Safari; protected by hashed, rate-limited PIN. | `unclear` (ours) | LlamaPresenter has remote/screen links (`/show/<token>`, `/lower3rd/<token>`, `/stage/<token>`) verified in `Present` menu & `Devices`, **not** a musician chord view. |
| **Chords above lyrics + Sync ON/OFF** | Sync ON follows main screen section/slide live. Sync OFF lets musicians scroll & open other songs without touching main screen; one tap returns to live. | `unclear` (ours) | Explicit requirement in your prompt. |
| **Strict read-only isolation + local transpose/text size** | iPad can never control main screen. Transpose & text size apply to that iPad only. | `unclear` (ours) | Explicit requirement in your prompt. |
| **Wi-Fi drop resilience + Option C offline PWA + PDF export** | Keeps showing current song and auto-reconnects if Wi-Fi drops. Installable Home Screen PWA caches active playlist/library offline; one-tap PDF / standalone HTML emergency export. | `unclear` (ours) | Confirmed **Option C**. |

---

## Phase 3: Bible Search, Multiple Languages & Licensed Import

| Feature | How It Behaves (Verified Details) | Status | Notes |
| --- | --- | --- | --- |
| **Reference lookup, Browse (`Ctrl+F`) & word search** | Type reference (`John 3:16`, `Romans 2:11-15`), click `Add`, or press `Browse (Ctrl+F)` to pick book → chapter → verse range or Whole chapter, or search words inside Scripture. Built-in public-domain English editions seen live: `WEB`, `KJV`, `Geneva 1599`, `Douay-Rheims`, `ASV 1901`, `Basic English`, `Catholic Public Domain 2009`. | `tried` + `only read about` | Verified live in `/studio` `Scripture` tab + Guide 04. |
| **Passage cards & verse editing** | Collapsible passage blocks (`Collapse all`), add adjacent verse tiles (`Add verse 10`, `Add verse 16` — hold for rest of chapter), `Join with the next verse`, `Remove this verse` / `Remove this verse and the rest`. | `tried` | Verified live on `Romans 2:11-15` in `/studio`. |
| **Multiple Bible languages synchronized** | Single passage stays synchronized across languages; toggle each language per output (`Audience`, `Stage`, `Stream/Lower3rd`). One passage moves together so languages never drift. | `tried` + `only read about` | Verified live rail + Guide 05. |
| **Licensed Bible file import (1,000+ free archives)** | Guide 05 lists `Beblia XML`, `Zefania XML`, `OpenSong Bibles`, and `eBible.org USX/USFM` as import sources; custom uploaded translations remain local/private. Our app adds a **licence confirmation check** before importing. | `only read about` | Verified in Guide 05 (`/guides/multiple-bible-languages`). |

---

## Phase 4: Templates, Backgrounds, Media & Transitions

| Feature | How It Behaves (Verified Details) | Status | Notes |
| --- | --- | --- | --- |
| **Custom slide templates** | Safe-area-aware canvas + inspector controlling font, size, case, color, alignment, outline, shadow, plate, line spacing. Switch preview to **2 languages** to judge bilingual stacking/separate areas and save reusable templates. | `only read about` | Verified in Guide 06 & Guide 09 (`/guides/custom-slide-templates`). |
| **Media tray, scaling & Media Inspector** | Bottom collapsible `MEDIA` tray with Cards/List view, size slider, and transition selector. `Settings → Import` sets default scaling (`Scale to Fit`, `Scale to Fill`, `Stretch to Fill`, `Scale + Blur`), Image/Video behavior (`Background`/`Foreground`), Video playback (`Loop`/`Stop`/`Next`), Audio playback (`Next`/`Loop`/`Stop`), and `Clean Up Unlinked Media`. Media Inspector adds framing/crop, waveform trimming, fades, cue bookmarks, play rate, and audio channel routing. | `tried` + `only read about` | Tray & Import settings verified live; Inspector verified in Guide 14 (`/guides/media-inspector`). |
| **Transitions system** | Unified visual picker (`Cut`, `Fade`, custom transitions like `Crossfade 320ms`, push, wipe) with tunable speed/direction, saved favorites, and **scope overrides**: workspace default, per-song, per-presentation, per-single slide, per-message enter/exit, and separate media/video input transitions. | `tried` + `only read about` | Verified pickers live in `Show`/`Messages`/`Presentations` + Guide 13 (`/guides/transitions`). |

---

## Phase 5: Stage Display, Timers, Messages, Props, Looks, Actions & Test Patterns

| Feature | How It Behaves (Verified Details) | Status | Notes |
| --- | --- | --- | --- |
| **Stage Display dashboard** | Live preview card showing `CURRENT SLIDE`, `NEXT SLIDE`, `CLOCK`, `AGENDA`, `STAGE MESSAGE`. Top buttons: `Timer on stage`, `Mirror to stage`, `Clear timer`, `Flash`. Controls: `-1m` (plus custom amount), Previous/Start/Next timer, `+1m` (plus custom), `Reset`, `LEFT`/`NOW`/`ENDS` readouts. Quick stage messages bar with White/Green/Red text, Bold, Capitals, Show, and Full-screen toggle. | `tried` | Verified live in `/studio` `Stage` tab & screenshot. |
| **Timers (Agenda + General)** | Two timer groups: **Stage/Agenda timers** (run one at a time, support title, speaker, notes, labels, linked auto-handoff, reorderable) and **General timers** (multiple independent countdowns running together). Usable full-screen, in Messages, and in Props. | `tried` + `only read about` | Verified live in `Stage` tab + Guide 18 (`/guides/timers`). |
| **Messages workspace** | Saved reusable messages with own theme preview/edit, live text box, **insert-at-cursor chips**: custom `{{Name}}` variables, `Clock` / `Clock 24h` / `Clock 12h`, `{{agenda:any}}`, `{{agenda:Timer 1}}`, `{{timer:Timer 1}}`. Destination checkboxes (`Projector`, `Stream`), `Dismiss` (`Manually`, `5s`, `8s`, `10s`, `15s`, `30s`, `60s`), separate Enter/Exit transitions, and `Show`/`Flash` buttons. | `tried` | Verified live in `/studio` `Messages` tab + Guide 11. |
| **Props** | Persistent live graphics/overlays (logos, countdowns, banners) above slides with independent timing, auto-clear, separate enter/exit transitions, and output targeting (`Show on…`). Dock tab has Search, Grid/List view, prop size slider (`80–320`), New prop, Edit design. | `tried` + `only read about` | Verified dock tab live + Guide 08 (`/guides/props`). |
| **Audience Looks (A–D quick recall)** | Named visibility presets (`Default`, `Words only`, `Media only`, `Edit Looks…`) controlling which layers/content/languages appear on each output, paired with text layouts and recalled via **A–D** buttons. | `tried` + `only read about` | Dropdown verified live + Guide 15 (`/guides/looks`). |
| **Actions (automation macros)** | Named colored one-click buttons bundling timers, messages, props, Looks, and Stage layouts (e.g., `Clear Everything`, `Welcome`). Can also be attached to trigger automatically when a song/slide goes live. Dock tab has Search, Grid/List, size slider (`56–200`). | `tried` + `only read about` | Verified dock tab live + Guide 19 (`/guides/actions`). |
| **Test Patterns** | Opened from Desktop Display settings (`Test Patterns…`): output identification, **Blend Grid** (framing/geometry), **Radar** (motion), **Color Bars**, **Gradients**, **Solid Colors**, **Checkerboards**, **Focus** (sharpness/readability), and **audio/video sync** verification. | `only read about` | Verified in Guide 16 (`/guides/test-patterns`). Desktop-only. |

---

## Phase 6: Lower Thirds, OBS Browser Source, NDI, Music & Audio Routing

| Feature | How It Behaves (Verified Details) | Status | Notes |
| --- | --- | --- | --- |
| **Lower thirds & live output links** | `Present` menu & `Settings → Devices` provide separate live links for **Screen** (`/show/<id>`), **Stream** (`/lower3rd/<id>` transparent OBS/vMix/Ecamm browser source), and **Stage** (`/stage/<id>`), plus live connection status (`Not yet` / `Connected`) and Refresh controls. | `tried` | Verified live in `/studio` `Present` menu & `Settings → Devices`. *(Our app hosts these locally on church Wi-Fi with PIN/token protection.)* |
| **NDI (and Syphon on Mac)** | Desktop app sends any output over NDI and receives cameras, capture cards, and NDI sources (plus Syphon on macOS). *(Requires free NDI Runtime installed separately; I will ask first.)* | `only read about` | Verified in `/features`, `Settings → Agents`, and Guide 17. |
| **Music player & Audio routing** | Docked right-rail `Music` tab with libraries, drag-drop `Add files`, `Shuffle`, `Filter tracks`, `Fade length` slider (`0–5000 ms`, default `0.7s`). `Settings → Audio` supports **2 / 4 / 8 / 16 output channels**, separate **Inspector** preview device vs **Main Output** device, channel Routing button, **Level slider (`-60` to `+6 dB`)**, and **Delay (`ms`)**. | `tried` + `only read about` | Verified live in `Music` tab & `Settings → Audio` + Guide 07 (`/guides/music`). |

---

## Phase 7: Importers, Phone Remote, MCP Server & Background Video Maker

| Feature | How It Behaves (Verified Details) | Status | Notes |
| --- | --- | --- | --- |
| **Presentations & PowerPoint/PDF import** | Dedicated `Presentations` workspace with `Templates`, `New`, slide grid, `Loop slides automatically`, presentation notes, transitions, and per-slide / whole-deck **`Also show on the stream when live`** toggle. Guide 12 covers `.pptx`, `.pdf`, and OpenDocument imports. | `tried` + `only read about` | Workspace verified live in `/studio`; import pipeline verified in Guide 12 (`/guides/presentations`). |
| **ProPresenter import** | Import `.pro` and `.proBundle` files (drag-and-drop or Import button) extracting song lyrics into cards; identical lyric slides deduplicated; themes/media/Looks/Props/Actions are NOT imported (recreated). | `only read about` | Verified in Guide 03 (`/guides/migrate-from-propresenter`). |
| **Phone remote control** | PIN-protected mobile web remote on same Wi-Fi (separate from the **read-only** iPad chord view) to control slides/timers/messages from anywhere in the room. | `only read about` | Listed on `/pricing` and home FAQ; exact mobile remote screen `unclear`. |
| **Local MCP server for AI agents** | Desktop `Settings → Agents`: off by default, toggle `Allow outside agents to connect`, listens on `127.0.0.1` only, rejects web-page requests, requires private bearer token (rotatable). Provides ready setup snippets for Claude Code, Codex, and Gemini CLI. Agents can read/write songs, presentations, templates, playlists, and render background videos — **cannot** go live, change slides on screen, run actions, or control outputs. | `tried` (desktop notice) + `only read about` | Verified full architecture in Guide 01 (`/guides/ai-agents`). |
| **Background video maker (AI Video Studio)** | Standalone window opened from Media. Start from built-in procedural looks (e.g., *Light Rays*, *Bokeh Lights*, *Daybreak*, *Passing Clouds*, *Fluted Glass*, *Light Leaks*, *Edge Glow*, *Refracted Light*, *Warm Glow*, *Prism Light*, *Glowing Word*, *Names Wall*, etc. — 86 looks advertised). Pick colourway, movement speed, loop length, size (`HD`, `4K`, `720p`, `Vertical`, `Square`, `4:3`, `Ultrawide`, `Custom`), render `Draft`/`Standard`/`High`, seamless whole-number loop, add directly to Media. *(We will build **original** procedural loops locally — zero copied Llama Presenter look assets.)* | `only read about` | Verified in Guide 02 (`/guides/ai-video-studio`). |
| **Custom keyboard shortcuts** | Desktop-only customizable hotkeys inside `Settings → Keyboard Shortcuts`. | `tried` | Confirmed desktop-only notice live in `/studio`. |

---

## Remaining `unclear` Items
1. **Exact `.llama` file schema** (not public; we use human-readable UTF-8 ChordPro `.cho` files per your requirement anyway).
2. **Exact mobile phone remote layout** (no dedicated guide in the 19 guides; we'll design a crisp, large-button mobile remote in Phase 7).
3. **Exact `Picture` / `Keystone` / `Transparency` slider ranges** inside `Display` modal (tabs observed live, individual sliders not clicked through to avoid changing any settings).
4. **Exact Template Editor inspector controls** (covered by Guide 09 summary; we didn't edit existing live templates to avoid modifying your account).
