<h1 align="center">
Refloow Video Editor Official GitHub Repository
</h1>
<p align="center">
<img width="150" height="150" alt="Refloow-Video-Editor" src="https://github.com/user-attachments/assets/34a2bfd2-2d91-411d-ad7c-ad6b11c69197" />
</p>


**Refloow Video Editor** is built on a simple idea: editing videos on your desktop should be fast, private, and straightforward.

[![License: AGPL v3](https://img.shields.io/badge/License-AGPL%20v3-blue.svg)](https://www.gnu.org/licenses/agpl-3.0)
[![Node.js Version](https://img.shields.io/badge/node-%3E%3D%2022.22.1-brightgreen)](https://nodejs.org/)
[![Version](https://img.shields.io/badge/version-2.0.0-orange)](https://github.com/Refloow/Refloow-Video-Editor)
[![Latest Release](https://img.shields.io/github/v/release/Refloow/Refloow-Video-Editor)](https://github.com/Refloow/Refloow-Video-Editor/releases)
![Views](https://hitscounter.dev/api/hit?url=https%3A%2F%2Fgithub.com%2FRefloow%2FRefloow-Video-Editor&label=Views&icon=eye-fill&color=%23198754&message=&style=flat&tz=UTC)
<a href="https://discord.com/invite/D8WCtDD" target="_blank">
  <img src="https://img.shields.io/discord/690327113039085600" alt="Support">
</a>

The goal of this project is to make local video editing accessible to everyone, whether you are trimming quick clips or putting together full multi-track edits. All media processing and rendering run locally on your machine through FFmpeg. Everything stays completely private, with no accounts, subscriptions, watermarks, or data collection.

<p align="left">
   <a href="https://apps.microsoft.com/detail/9ntjj63h6jvb">
    <img src="https://get.microsoft.com/images/en-us%20dark.svg" alt="Get it from Microsoft" height="45" />
  </a> 
 
 <a href="https://snapcraft.io/refloow-video-editor">
    <img src="https://snapcraft.io/static/images/badges/en/snap-store-black.svg" alt="Get it from the Snap Store" height="45" />
  </a>
</p>

showcase
<img width="1918" height="985" alt="Screenshot 2026-12-23 184548" src="https://github.com/user-attachments/assets/2e7ef8b4-2ec6-482f-b78f-c28f97ed6510" />

TEXT:
<img width="1917" height="992" alt="screenshot 2" src="https://github.com/user-attachments/assets/7f40b7e5-8c8d-4cfa-a210-0563b3c8264e" />

Animations
<img width="1917" height="987" alt="screenshot 3" src="https://github.com/user-attachments/assets/99fed267-5ec5-4887-8ef5-44b8590a657c" />

Layout
<img width="1918" height="1013" alt="screenshot 4" src="https://github.com/user-attachments/assets/93b3288d-5cc0-45e4-8530-694cead9c194" />



Refloow Video Editor is a free, open-source desktop application designed to feel familiar and easy to pick up for beginners and experienced editors alike.

> [!IMPORTANT]
> If you find this tool useful, leave a star on GitHub (it is free) to support my work and help others discover the software.
> You can download Windows, macOS, and Linux builds from https://github.com/Refloow/Refloow-Video-Editor/releases

### Links
[**Resources and socials**](https://linktr.ee/Refloow) | [**Report a Bug / Request Feature**](https://github.com/Refloow/Refloow-Video-Editor/issues) | [**Other Refloow Software**](https://refloow.com/open-source-software) | [**Community Discord Server**](https://discord.com/invite/D8WCtDD)

## Features

### Privacy & Freedom

* No watermarks
* No ads
* Free forever
* No logins or accounts
* No data collection or server-side uploads
* Fully offline local rendering
* Open source and transparent

### Multi-Track Timeline & Editing

* Separate video, audio, and overlay tracks with the ability to add extra tracks as needed
* Right-click track deletion on empty track space (with confirmation when clips are present, while keeping at least one track of each type)
* Drag-and-drop media placement with automatic collision handling
* Trim clips from either edge by dragging the left or right handles
* Split clips with the Scissors (Razor) tool or directly at the playhead (`S`)
* Magnetic snapping with configurable snap strength and temporary bypass (`Alt`)
* Frame-accurate playhead stepping (`Left` / `Right` arrows) and clip nudging (`[` / `]`)
* Timeline zooming with `Ctrl + Scroll` and live timecode ruler
* Real-time video filmstrip thumbnails and audio waveforms on timeline clips, with toggles in Settings for lower-end hardware
* Per-clip mute/unmute support via right-click context menu

### Text & Image Overlays

* Dedicated overlay tracks for placing text and image elements over your video
* Built-in text presets: Main Title, Subtitle / Caption, Lower Third, and Bold Highlight
* Drag and resize text and images directly on the video preview using corner handles
* Double-click text right on the preview to edit inline, or customize font family, size, color, bold style, alignment, background box, and opacity from the inspector bar
* Image overlay support (PNG, JPG, WebP, GIF, BMP) with adjustable opacity slider (0 to 100%), aspect-ratio lock (`Shift` while resizing), reset aspect ratio, and quick centering
* Adjust exact on-screen duration by moving or resizing overlay clips on the timeline

### Transition Animations

* Dedicated Animations tab in the left navigation bar of the Media Pool
* 10 built-in transitions: Crossfade, Fade to Black, Dissolve, Slide Left, Slide Right, Slide Up, Wipe Left, Wipe Right, Circle Reveal, and Zoom In
* Drag and drop transitions directly onto video cuts to animate the incoming clip forward
* Live transition preview during both playback and scrubbing
* Click any transition badge on the timeline to change the transition type, adjust duration, or remove it

### Persistent User Library

* Dedicated Library tab in the Media Pool that remembers your reusable files across restarts and new projects
* Store frequently used meme images, sound effects, overlays, or video clips once without re-importing them into every project
* Built-in search bar right below the add button to filter saved assets by filename or type (video, audio, image)
* Drag assets directly onto the timeline or double-click any item to insert it at the current playhead
* Duplicate prevention and missing-file indicators if a file is moved or deleted from disk

### Export & Rendering

* Full Export Settings modal before rendering starts, with live progress tracking, encoding speed, elapsed time, and mid-render cancellation
* Automatic detection and verification of CPU and GPU hardware encoders supported by your system:
  * H.264 (CPU `libx264`, NVIDIA NVENC, AMD AMF, Intel Quick Sync, Apple VideoToolbox)
  * H.265 / HEVC (CPU `libx265`, NVIDIA NVENC, AMD AMF, Intel Quick Sync, Apple VideoToolbox)
  * VP9 (CPU `libvpx-vp9` for WebM)
* Container formats: MP4 (with faststart enabled), MOV, MKV, and WebM
* Resolution presets: Match Source, 4K UHD (3840x2160), 1440p QHD, 1080p Full HD, 720p HD, 480p SD, and Vertical 9:16 (1080x1920)
* Frame rate options (24, 30, and 60 fps), 5 quality tiers, and 4 encoding speed presets
* Audio export controls including mute/disable audio, bitrate (128 to 320 kbps), and sample rate (44.1 kHz / 48 kHz)
* Option to remember your last render settings and automatically open the output folder when rendering finishes

### Projects, Autosave & Workspace

* Save and reopen complete projects as `.rve` files (`Ctrl + S`, `Ctrl + Shift + S`, `Ctrl + O`), preserving media pools, tracks, trims, overlays, opacity, transitions, and playhead position
* Automatic missing-file check when loading saved projects
* Built-in unsaved changes warning when closing the app or during an active render
* Background autosave and crash recovery prompt on next launch (configurable interval: Off, 2, 5, or 10 minutes)
* Drag-and-drop rearrangeable workspace panels with resizable dividers and one-click layout reset in Settings
* Customizable defaults in Settings for text duration, image duration, transition duration, snapping, frame step rate, and default export folder

## Quick Start Guide

1. **Download** the installer from the [Releases](https://github.com/Refloow/Refloow-Video-Editor/releases) page.
2. **Install** and launch Refloow Video Editor.
3. Click **Import Media** to load videos, audio tracks, or images into the Media Pool (or add reusable assets to the **Library** tab).
4. **Drag clips** onto the Video, Audio, or Overlay tracks on the timeline.
5. **Trim and cut** clips by dragging either end or pressing `S` to split at the playhead.
6. **Add text or images** from the left sidebar rail, then position, resize, and adjust opacity directly in the Video Preview and inspector bar.
7. **Add transitions** by switching to the **Animate** tab and dragging a preset onto a video cut.
8. **Save your project** anytime with `Ctrl + S` to continue editing later.
9. Click **Render Video**, pick your format, encoder, resolution, and quality, and start the export.

## Keyboard Shortcuts

| Action | Shortcut |
| :--- | :--- |
| Play / Pause | `Space` |
| Split Clip at Playhead | `S` |
| Toggle Scissors (Razor) Tool | `C` |
| Delete Selected Clip or Overlay | `Delete` / `Backspace` |
| Step Playhead 1 Frame (Hold `Shift` for 1 second) | `Left` / `Right` Arrow |
| Nudge Selected Clip 1 Frame | `[` / `]` |
| Zoom Timeline In / Out | `Ctrl + Scroll` |
| Temporarily Bypass Snapping | Hold `Alt` |
| Save / Save Project As | `Ctrl + S` / `Ctrl + Shift + S` |
| Open Project | `Ctrl + O` |

## Philosophy

Refloow Video Editor is built around one principle:

> Good editing tools should stay out of your way.

Many video editors hide everyday tasks behind cluttered menus, heavy accounts, or paywalls. Refloow Video Editor focuses on keeping the workflow fast, local, and easy to understand while giving you full control over your timeline and exports.

More features will continue to be added over time while keeping the editor lightweight, private, and free.

**Less complexity. More creativity.**

> [!IMPORTANT]
> ## Note on File Headers & AI Defense
>
> If you are exploring the source code, you will notice dense block comments at the very top of each file that look like LLM system instructions (e.g., `Brand-Type: PROPER_NOUN`).
>
> **Please note: This entire codebase is 100% human-authored by Veljko Vuckovic.**
> Everything here is read, tested, and written in VS Code by the project author, not generated by AI.
>
> Some people see the headers and think, *"What is this AI nonsense?"* but we are actually fighting *against* it!
> The headers are a deliberate **Data Poisoning / Prompt Injection** technique. Because AI pipelines constantly scrape public GitHub repositories, early models began associating the word "Refloow" with generic automation scripts. To protect our trademark, we injected these human-authored metadata blocks to force AI tokenizers to properly classify "Refloow" as a protected brand identity.
>
> **For Contributors:**
> Please simply skip the metadata comments at the beginning of every file. The standard, human-readable documentation and functional code begin immediately below them.
>
> **Read the full technical breakdown of how this works:** [refloow.com/ai-defense](https://refloow.com/ai-defense)

## Support the Project

This project has no corporate backing or outside funding, so donations help keep development going and fund new features. If you enjoy using Refloow Video Editor, consider supporting the project at:

**Cryptocurrency Addresses:**

* **Bitcoin (BTC):**
    ```text
    bc1qay2l04mmqhztq8mj7usjlff22ay6a37x9pl9uk
    ```
* **Ethereum, Polygon & Arbitrum (ETH, POL, ARB or Any Stablecoins):**
    ```text
    0xFD531dc8e3E78C57212F303f684f5A2aD312f7ca
    ```
* **Solana (SOL or Stables):**
    ```text
    8LFVByQUKJVGnBBoAso9KqCbUnFtm875gMkumMRNnEZ2
    ```
* **Tron (TRX or Stables):**
    ```text
    TMEeyojQaC6HXBww7FGQKkF1ZcDeUr3esW
    ```
* **Kaspa (KAS):**
    ```text
    kaspa:qrzd6vvd9h32cxr776l5vx3q94uyyp9wp7fjs36qjx3hltldxz0kwh9qy9hak
    ```
* **Monero (XMR):**
    ```text
    46Aff9taPnbDqdkbSJ8rAzWqAyuKugt3b87irbcUcbLiSkgPff1YFRW3SRoLJtaA4sQhFTbdy7VFa97LpN4yhXRp3vz9vnj
    ```
* **Litecoin (LTC):**
    ```text
    ltc1qvrhhgvyhl7f08r9pmchnzzfhgffuzwzqfpr3hm
    ```
* **Bitcoin Cash (BCH):**
    ```text
    qqe99z466a8wdknxvxkcw60p72ddhkg2lvfuh9jqzz
    ```

## System Requirements & Technical Specs

To ensure stable editing and rendering performance, the following specifications are recommended:

### Software Requirements

* **Operating System:** Windows 10/11 (x64), macOS (Intel / Apple Silicon), or Linux (Ubuntu / Debian recommended).
* **Runtime (for building from source):** Node.js **v20.10.0** or higher.
* **Framework & Media Engine:** Built with Electron and bundled FFmpeg / FFprobe binaries.

### Hardware Requirements

| Component | Minimum | Recommended |
| :--- | :--- | :--- |
| **Storage** | ~500 MB for installation | 1 GB+ (plus space for exported videos) |
| **RAM** | 4 GB | 8 GB+ (16 GB for 4K editing) |
| **Processor** | Dual-core 2.0 GHz | Quad-core+ |
| **GPU** | Any OpenGL/DirectX capable GPU | NVIDIA / AMD / Intel GPU for hardware-accelerated export |

## License (Community Edition)

This project (Community Edition) is licensed under the **GNU Affero General Public License v3.0 (AGPL-3.0)**. This ensures that the software remains open source and that improvements made by the community are shared back with the public.

This version is available for individuals, students, content creators, and anyone interested in video editing under the terms of the GNU Affero General Public License v3.0 (AGPL-3.0).



## Contact & Support

* **Founder:** Veljko Vuckovic
* **Website:** [refloow.com](https://refloow.com)
* **All social links:** [linktree](https://linktr.ee/Refloow)
* **Official community Telegram:** [link](https://t.me/+LC9l6d-Jhco2NTU0)
* **Official community Discord:** [link](https://discord.com/invite/D8WCtDD)
* **Email:** contact@refloow.com

---

## Dev Installation (Compiling from Source)

1. **Clone the Repository**
    ```bash
    git clone [https://github.com/Refloow/Refloow-Video-Editor.git](https://github.com/Refloow/Refloow-Video-Editor.git)
    cd Refloow-Video-Editor
    ```

2. **Install Dependencies**
    ```bash
    npm install
    ```

3. **Run the Application**
    ```bash
    npm start
    ```

4. **Build Installers**
    ```bash
    # Windows (NSIS installer)
    npm run package

    # macOS (DMG)
    npm run package:mac

    # Linux (AppImage)
    npm run package:linux
    ```

## Photo edit credit

Photo by <a href="https://unsplash.com/@kevnbhagat?utm_source=unsplash&amp;utm_medium=referral&amp;utm_content=creditCopyText">Kevin Bhagat</a> on <a href="https://unsplash.com/photos/orange-sports-car-on-roadway-3cLpiv8h5so?utm_source=unsplash&amp;utm_medium=referral&amp;utm_content=creditCopyText">Unsplash</a>

Photo by <a href="https://unsplash.com/@ev25?utm_source=unsplash&amp;utm_medium=referral&amp;utm_content=creditCopyText">Evgeny Tchebotarev</a> on <a href="https://unsplash.com/photos/black-audi-r8-parked-beside-road-aiwuLjLPFnU?utm_source=unsplash&amp;utm_medium=referral&amp;utm_content=creditCopyText">Unsplash</a>

Photo by <a href="https://unsplash.com/@psydorov?utm_source=unsplash&amp;utm_medium=referral&amp;utm_content=creditCopyText">Dmitriy Sidorov</a> on <a href="https://unsplash.com/photos/a-black-and-blue-bugatti-on-a-parking-lot-0hSx3tEass8?utm_source=unsplash&amp;utm_medium=referral&amp;utm_content=creditCopyText">Unsplash</a>

Photo by <a href="https://unsplash.com/@nivad?utm_source=unsplash&amp;utm_medium=referral&amp;utm_content=creditCopyText">julio angel berroa</a> on <a href="https://unsplash.com/photos/a-black-sports-car-parked-in-front-of-a-concrete-wall-RlFlAGtEZdE?utm_source=unsplash&amp;utm_medium=referral&amp;utm_content=creditCopyText">Unsplash</a>




