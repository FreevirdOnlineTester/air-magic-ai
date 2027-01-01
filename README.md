# ✨ Air Magic AI

<p align="center">
  <img src="docs/images/hero-banner.jpg" alt="Air Magic AI — Hand tracking, glowing neon portal & iris reticle" width="100%" />
</p>

**Draw in the air. Talk live with AI. Morph shapes in real time. Scan objects with AR labels.**

Air Magic AI is a **60 FPS browser-native interactive studio** that combines local computer vision (**MediaPipe Hand + Face/Iris Tracking**) with **Gemini Live API** (full-duplex voice, 1 FPS video understanding, and native tool calling).

Zero lag for drawing (everything tracks locally on your GPU), paired with a real-time conversational AI buddy that **sees your face, hears your mic, draws glowing shapes when you speak, morphs them live, writes neon text, and tags objects you hold up to the camera** — in Hindi, Hinglish, or English.

---

## 📸 Showcase

| Air-Canvas & Real-Time Shape Morphing *(concept)* | AR Live Object Scanner *(concept)* |
| :---: | :---: |
| <img src="docs/images/air-canvas-morph.jpg" alt="Air drawing a neon heart morphing into a golden star with hand skeleton and iris rings" width="100%" /> | <img src="docs/images/ar-object-scanner.jpg" alt="Holding up a red pen with glowing cyan AR brackets and PEN label" width="100%" /> |
| *Index-finger drawing, hand skeleton nodes, iris rings & 60 FPS heart → star morph* | *Hold up any object to lock a glowing AR name badge (`PEN`, `Phone`, `Bottle`, etc.)* |

<p align="center">
  <img src="docs/images/launch-screen.png" alt="Air Magic AI — Live App Launch Screen" width="76%" /><br/>
  <sub><em>Actual running app launch screen (Phase 3 — MediaPipe 60 FPS + Gemini Live Studio)</em></sub>
</p>

---

## 🚀 Key Features

### 1. 60 FPS Air-Canvas (Local GPU Vision)
- **Zero-lag hand tracking** powered by `@mediapipe/tasks-vision` (`HandLandmarker`, up to 2 hands).
- **One Euro Filter (`1€` Filter)** adaptive smoothing eliminates hand jitter while keeping fast strokes ultra-responsive.
- **4 Brush Render Modes:** `Neon Glow`, `Solar Fire`, `Laser Core`, and animated `Prism Flow` rainbow.
- **12 Neon Color Presets + Custom Hex Color Picker** (`Arc Cyan`, `Ice Blue`, `Royal Violet`, `Pulse Pink`, `Crimson Red`, `Ember Orange`, `Solar Gold`, `Acid Lime`, `Bio Volt`, `Ocean Mint`, `Starlight White`, `Prism Flow`, plus any `#HEX` color).
- **Two-Hand Control:** Second hand pinch distance dynamically adjusts brush thickness live.
- **Undo, Shockwave Clear, and Save PNG** (exports webcam + glowing strokes + neon text together).

### 2. Eye, Iris & Facial Expression FX
- **478 3D Face Landmarks** via `FaceLandmarker`, including **iris centers (`#468` & `#473`)** and facial blendshapes.
- **Real-time Iris Gaze Reticle** (`LEFT`, `RIGHT`, `UP`, `DOWN`, `CENTER`).
- **Wink (Left/Right)** cycles brush colors with eye spark bursts.
- **Smile & Surprised (`WOW`)** trigger glow particle bursts and radial shockwaves.
- Procedural **Web Audio API SFX** (no external MP3 dependencies).

### 3. Gemini Live Full-Duplex Voice & Vision (`Go Live`)
- Real-time bidirectional WebSocket proxy (`/ws/live` → Gemini `BidiGenerateContent` using **`gemini-3.8-live`**).
- Streams **downsampled 16kHz PCM microphone audio** (`realtimeInput.audio`) + **1 FPS composited webcam/canvas JPEG frames** (`realtimeInput.video`).
- Plays back **gapless 24kHz native Gemini audio** with **barge-in interruption** support.
- Injects live gesture & eye events (`wink`, `smile`, `wow`, `palm clear`) directly into the AI session.
- **4 AI Personalities:** `Hinglish Roast`, `Hype Artist`, `AURA-7 HUD (JARVIS-style)`, `Sketch Guesser`.
- **5 Native Gemini Voices:** `Puck`, `Aoede`, `Charon`, `Fenrir`, `Kore`.
- **Clean Live Captions & Transcripts:** Uses `outputTranscription` while stripping internal reasoning/thought headers and fenced code blocks.
- **Built-in Mic Device Picker & `Test Mic` Level Meter:** Choose your exact microphone when multiple mics (e.g., webcam, USB mic, virtual mic) are present.

### 4. Voice-to-Shape Drawing (`draw_shape` Tool)
- Speak naturally in Hindi, Hinglish, or English (e.g., *"Ek pink heart bana do"*, *"Bada golden star bana"*, *"Doctor Strange portal draw kar"*).
- **21 Built-in Vector Presets:** `circle`, `heart / dil`, `star / tara`, `triangle`, `square`, `rectangle`, `diamond`, `pentagon`, `hexagon`, `lightning / bijli`, `arrow`, `spiral`, `infinity`, `sun`, `moon`, `cloud`, `house / ghar`, `flower`, `crown / taj`, `smile`, `portal`.
- **Custom Vector Doodles:** Supports AI-generated normalized `strokes` polylines for non-preset requests.
- **Animated Laser Self-Drawing:** Shapes draw themselves stroke-by-stroke with a glowing laser cursor, trailing sparks, and a completion shockwave.

### 5. Real-Time 60 FPS Shape Morphing (`morph_shape` Tool)
- Smoothly transforms **any existing shape on screen** (hand-drawn or AI-drawn) into another shape in real time.
- Uses **arc-length contour resampling (`104` evenly spaced points)** + **phase alignment** to prevent twisting/tangling.
- Smooth `easeInOutCubic` geometry + **RGB neon color interpolation** + energy sparks.
- Trigger by **voice** (*"Is circle ko golden star me morph kar do"*) or the 1-click **`Morph`** button in the bottom bar.

### 6. Live AR Object Scanner (`label_object` Tool + `Scan` Button)
- Hold up any physical object (pen, phone, bottle, watch, mug, headphones, etc.) and get a **glowing Iron-Man-style AR callout badge** locked near the object spot (`PEN`, category, short witty note).
- Works automatically during **`Go Live`** or on-demand via the bottom-bar **`Scan`** button (`POST /api/scan-object` with `gemini-flash-latest`).

### 7. Neon Typewriter Text Writer (`write_text` Tool + `Text` Button)
- Ask AI to write **any text, name, quote, or banner** directly on screen with a smooth typewriter animation + blinking cursor (`▌`).
- **4 Text Styles:** `neon`, `fire`, `cyber` (glass HUD card), `banner` (wide glow strip).
- **4 Sizes:** `small`, `medium`, `large`, `hero`.
- Also includes a manual inline **`Text`** input box in the bottom bar.

### 8. Gesture Physics & Gravity Sandbox (`Doctor Strange Mode` + `physics_control` Tool)
- Custom 60 FPS rigid-body-style physics engine (`src/physics/physicsEngine.ts`) — any hand-drawn stroke, voice shape, or morphed shape **falls, spins, collides, and bounces** with sparks & SFX!
- **Hand Forces:** `Pinch` = grab & fling with tractor tether, `Open Palm` = repulsor Force Push wave, `Fist` = telekinetic magnet pull, **`Two Hands`** = swirling **Doctor Strange Black Hole** (pull hands apart fast for a **Supernova Explosion!**).
- **3 Gravity Presets:** `Earth G`, `Zero-G`, and `Anti-G`, plus `Drop 3` and `Boom` quick controls.
- **Voice Commands:** *"Physics mode on karo aur 5 golden stars gira do!"*, *"Zero gravity kar do!"*, *"Supernova blast!"*.

### 9. Auto-Failover AI Router (`FreeLLMAPI` / `OmniRoute` / OpenAI-Compatible `/v1`)
- Optional server-side failover endpoint in `server/relay.mjs` + `LiveAiDrawer.tsx` (`FALLBACK_BASE_URL`, `FALLBACK_API_KEY`, `FALLBACK_MODEL`).
- If Gemini returns a rate limit (`429`) / error or is unset, **`React`** and **`Scan Object`** automatically fail over to any OpenAI-compatible router (**[FreeLLMAPI](https://github.com/tashfeenahmed/freellmapi)**, **[OmniRoute](https://github.com/ChrisCompton/omniroute)**, OpenRouter, Groq, or local Ollama).
- *Note: Full-duplex voice (`Go Live`) uses Gemini's direct `BidiGenerateContent` WebSocket locked to the consistent soft female **`Aoede`** voice (`temperature: 0.55`).*

### 10. Face-Locked AR Filters & Accessories (`set_face_filter` Tool + `AR` Button)
- **7 live 60 FPS accessories** locked directly to MediaPipe `FaceLandmarker` landmarks — auto-scaling and rotating smoothly with your head tilt!
- **`👑 Crown`**, **`🕶️ Neon Shades`** (animated lens sheen), **`⚡ Laser Eyes`** (aims with your real iris gaze!), **`😇 Angel Halo`**, **`😈 Devil Horns`**, **`🐱 Cat Ears + Whiskers`**, and **`🤖 Cyber HUD`**.
- **Stack multiple filters at once**, toggle manually from the **`AR`** popover in the bottom dock, or command by voice (*"Mere sar pe golden crown lagao"*, *"Eyes se laser nikalo!"*, *"Saare filters hata do"*).
- Exported cleanly inside **`Save PNG`** snapshots!

### 11. Creative Top-Center Editorial Kinetic Subtitles (`Live Captions`)
- Words stream **live word-by-word at the top center of the stage** directly as **`Aoede` / `Sky`** speaks (`outputTranscription` real-time chunks).
- **Mixed Editorial Font Pairing:** Regular spoken words in bold **`Syne`** geometric display + emotional/magic keywords (`heart/dil`, `crown/star/gold`, `fire/boom/laser`, `magic/portal/gravity/morph`) dynamically switching into **`Playfair Display` italic serif** with gradient neon glow & tiny floating sparkles!
- Active spoken word lifts & bounces with a glowing **underline energy bar** beneath a delicate **`─── ✦ AOEDE · LIVE ───`** eyebrow light beam; fades gracefully ~3s after speaking ends.
- **3 Switchable Styles** in the `Sliders` menu: **`KINETIC`** (default), **`SUBTITLE`** (frosted capsule), **`TYPEWRITER`** (bracketed laser HUD + `▌`), or **`OFF`**.

### 12. OpenAI "Sky"-Inspired Liquid Voice Orb & Soft Persona (`☁️ Sky Soft`)
- **Dreamy 60 FPS Audio-Reactive Liquid Sphere** (`src/canvas/voiceOrb.ts`) — soft sky-blue, cloud-white & lavender morphing fluid layers with curved glass highlight and rippling outer rings (no boxy borders!).
- Driven in real time by **both** your microphone level (when listening) and a **24kHz Web Audio `AnalyserNode`** on Gemini's playback audio (when speaking)!
- **`☁️ Sky Soft` Default Persona** locked to soft female **`Aoede`** (`temperature: 0.55`) for warm, calm, smooth Hinglish conversations.
- Switch position anytime via `Sliders` menu → **`Sky Voice Orb`** (`STAGE` / `CORNER` / `OFF`).

---

## 🏗️ Architecture

```mermaid
flowchart LR
    Cam["Webcam + Mic (Browser)"] --> MP["MediaPipe Tasks Vision\n(Hand + Face/Iris, 60 FPS GPU)"]
    MP --> Filter["One Euro Filter + Gesture/Eye Engine"]
    Filter --> Canvas["Layered HTML5 Canvas\n(Neon Strokes, Morphs, AR Tags, Typewriter Text)"]
    Cam --> Audio["16kHz PCM Downsampler + 1 FPS JPEG"]
    Audio --> Relay["Local Node/Vite Relay (127.0.0.1)\n/api/* & /ws/live (.env API Key)"]
    Canvas --> Relay
    Relay <--> GLive["Gemini 3.8 Live\n(BidiGenerateContent + Tools)"]
    Relay <--> GVision["Gemini Flash Latest\n(Snapshot React & Object Scan)"]
    GLive --> AudioOut["24kHz Native Audio + Tool Calls\n(draw_shape, morph_shape, label_object, write_text, clear_canvas)"]
    AudioOut --> Canvas
```

**Why Hybrid?** Streaming raw video solely to a cloud LLM runs at ~1–2 FPS (too laggy for air drawing). Running **MediaPipe locally at 60 FPS** gives silky-smooth tracking and instant FX, while **Gemini Live** handles intelligence, speech, shape commands, morphing, object recognition, and text rendering.

---

## 🛠️ Tech Stack

| Layer | Technology |
|---|---|
| **Frontend** | React 19, TypeScript, Vite 8 |
| **Computer Vision** | `@mediapipe/tasks-vision` v1.5 (local `/wasm` runtime, `HandLandmarker` + `FaceLandmarker` with iris & blendshapes) |
| **Motion Smoothing** | Custom **One Euro Filter (`1€`)** |
| **Graphics & FX** | HTML5 2D Canvas (layered persistent ink + 60 FPS FX, particles, shockwaves, AR brackets, morph interpolation) |
| **Audio Engine** | Web Audio API (16kHz PCM downsampling, 24kHz gapless playback, procedural SFX, live RMS mic meter) |
| **Backend Relay** | Vite `configureServer` middleware + `ws` (Node.js) — keeps API key strictly server-side in `.env` |
| **AI Models** | Gemini Live API (`gemini-3.8-live` default; `gemini-3.1-flash-live-preview` / `gemini-4-live` supported) & Gemini Vision (`gemini-flash-latest` default) |
| **Icons & Styling** | `lucide-react`, custom glassmorphism dark-studio CSS (`Space Grotesk`, `JetBrains Mono`) |

---

## 📦 Requirements

- **Node.js** `v18+` (tested on `v22.24.0`)
- **Modern browser:** Google Chrome or Microsoft Edge (for WebGL/WASM acceleration & Web Audio)
- **Webcam & Microphone** (headphones recommended during `Go Live` to prevent speaker echo)
- **Optional (for AI features):** A free **Gemini API Key** from [Google AI Studio](https://aistudio.google.com/apikey)
  - *Note: Hand tracking, air-canvas, eye FX, manual neon text, and quick morph work 100% locally without an API key.*

---

## ⬇️ Download, Install & Run

### 1. Clone the repository
```bash
git clone https://github.com/FreevirdOnlineTester/air-magic-ai.git
cd air-magic-ai
```

### 2. Install dependencies
```bash
npm install
```

### 3. (Optional) Configure `.env`
You can skip this and paste your key inside the app UI (`Setup AI`), **or** create a `.env` file from `.env.example`:

```bash
# macOS / Linux
cp .env.example .env

# Windows (PowerShell)
Copy-Item .env.example .env
```

Edit `.env`:
```env
GEMINI_API_KEY=your_google_ai_studio_key_here
GEMINI_VISION_MODEL=gemini-flash-latest
GEMINI_LIVE_MODEL=gemini-3.8-live
```

### 4. Start the app (Frontend + Secure Local Relay)
```bash
npm run dev
```

Open **`http://127.0.0.1:5173/`** in Chrome or Edge, click **Start Live Camera**, and allow camera (and microphone when clicking **Go Live**).

### Production Build Check
```bash
npm run build
```

---

## 🎮 How to Use

### Hand Gestures & Eye Triggers
| Trigger | Action |
|---|---|
| ☝ **Index Finger Up** | Smooth glowing neon air-drawing |
| 🤏 **Pinch (Thumb + Index)** | Hover / lift pen without drawing |
| ✌ **Peace Sign** | Cycle to next neon brush color/style |
| 🖐 **Open Palm (Hold ~1s)** | Shockwave wipe / clear entire screen |
| 🙌 **2nd Hand Pinch Distance** | Adjust brush thickness live |
| 😉 **Wink (Left / Right)** | Cycle brush color + eye spark burst |
| 😄 **Smile / 😮 Wow** | Gold particle burst / radial shockwave |

### Voice Commands (with `Go Live` active)
- **Draw Shapes:** *"Draw a circle on screen"*, *"Ek glowing pink heart bana do"*, *"Doctor Strange portal bana"*, *"Ek ghar draw kar"*
- **Morph Shapes:** *"Is circle ko golden star me morph kar do"*, *"Isko flower me change karo"*, *"Crown bana do"*
- **Scan Objects:** Hold up any object and ask *"Ye kya hai? Naam screen pe likh do"* (or click **`Scan`**)
- **Write Neon Text:** *"Screen pe golden fire style me HELLO likh do"*, *"Banner me mera naam likh"*
- **Wear AR Filters:** *"Mere sar pe golden crown lagao"*, *"Cool neon shades pehna do"*, *"Eyes se red laser nikalo"*, *"Angel halo lagao"*, *"Devil horns lagao"*, *"Cat ears lagao"*, *"Iron Man HUD mask lagao"*, *"Saare filters hata do"*
- **Physics Sandbox:** *"Physics mode on karo aur 5 golden stars gira do"*, *"Zero gravity kar do"*, *"Anti gravity"*, *"Supernova blast"*
- **Clear Screen:** *"Clear kar do"* / *"Screen mita do"*

### Bottom Control Bar
- **`Skeleton` / `Gaze` / `SFX` / `TTS` / `Mirror`** — Toggle visual overlays, sound, browser TTS, and camera mirroring
- **`Text`** — Manually type glowing neon text onto the screen
- **`Morph`** — One-click real-time shape morph cycle (`Heart → Star → Infinity → Flower → Crown → Diamond → Circle`)
- **`Scan`** — One-click AR object scanner
- **`React`** — Trigger multimodal snapshot AI reaction on your current drawing
- **`Go Live`** — Start/stop full-duplex Gemini Live voice + 1 FPS video session

### Multiple Microphones?
If you have multiple mics (e.g., webcam mic, USB mic, virtual camera mic like Iriun Webcam):
1. Click top-right **`Gemini Live`** / **`Setup AI`**.
2. Under **Microphone Test**, pick your real mic from the dropdown.
3. Click **`Test Mic`** and speak — confirm the green volume bar bounces before clicking **`Go Live`**.

---

## 📁 Project Structure

```text
air-magic-ai/
├── public/
│   └── wasm/                 # Auto-copied from node_modules/@mediapipe/tasks-vision/wasm on npm install
├── scripts/
│   └── copy-wasm.mjs         # postinstall helper that sets up local MediaPipe WASM files
├── server/
│   └── relay.mjs             # Localhost API + Gemini Live WebSocket proxy (.env key stays server-side)
├── src/
│   ├── ai/
│   │   ├── geminiLiveClient.ts  # 16kHz downsampling, 24kHz playback, video stream, tool calls
│   │   ├── personas.ts          # AI personalities, voice options & shared types
│   │   └── reactionHook.ts      # Gemini snapshot reaction + local heuristic fallback
│   ├── audio/
│   │   └── sfx.ts               # Procedural Web Audio sound effects
│   ├── canvas/
│   │   ├── canvasRenderer.ts    # Strokes, hand skeleton, iris reticle, AR labels, top-center kinetic typography, FX
│   │   ├── faceFilters.ts       # 7 head-tracked AR filters (crown, shades, lasers, halo, horns, cat, cyber HUD)
│   │   ├── shapeGenerator.ts    # 21 vector shapes, color resolver, contour resampler & morph aligner
│   │   └── voiceOrb.ts          # Audio-reactive liquid-glass Sky Voice Orb renderer
│   ├── physics/
│   │   └── physicsEngine.ts     # 60 FPS rigid-body physics, grab/throw, palm push, fist pull & 2-hand black hole
│   ├── components/
│   │   └── LiveAiDrawer.tsx     # Gemini Live AI Studio slide-over + Mic Test & Picker
│   ├── vision/
│   │   ├── gestureEngine.ts     # Hand gesture classifier & iris gaze/blendshape analyzer
│   │   ├── oneEuroFilter.ts     # Adaptive 1€ smoothing filter
│   │   └── visionEngine.ts      # Shared MediaPipe HandLandmarker + FaceLandmarker loader
│   ├── App.tsx                  # Main 60 FPS studio loop, HUD & tool handlers
│   ├── main.tsx                 # React entry point
│   ├── styles.css               # Dark glassmorphism studio styles
│   └── types.ts                 # Shared TypeScript interfaces & 12 brush presets
├── .env.example                 # Sample environment variables (copy to .env)
├── .gitignore                   # Ignores .env, node_modules, dist, logs
├── index.html
├── package.json
├── tsconfig.json
└── vite.config.ts               # Attaches server/relay.mjs to Vite dev & preview servers
```

---

## 🔒 Security & Privacy

- `.env` is **gitignored** — your Gemini API key is never committed to Git or bundled into browser JavaScript.
- All Gemini requests go through the local Node relay bound to `127.0.0.1` (`GET /api/status` only returns a masked key hint like `••••1X1Q`).
- Hand/face/iris tracking runs **100% locally** in your browser via WebAssembly/WebGL; video/audio only leaves your machine when you click **`React`**, **`Scan`**, or **`Go Live`**.
- Note: On the Google AI Studio free tier, Google may use submitted prompts/media to improve its models — switch to a paid key if you need strict data confidentiality.

---

## 🗺️ Roadmap

- [x] Phase 1: 60 FPS MediaPipe Hand + Face/Iris Tracking & One Euro Filter Air-Canvas
- [x] Phase 2: Gesture/Eye Triggers, Particle FX, Procedural SFX & Local Reactions
- [x] Phase 3: Gemini Live Duplex Voice + 1 FPS Video + Vision Snapshot Reactions
- [x] Voice-to-Shape (`draw_shape`), AR Object Scanner (`label_object`), Neon Typewriter Text (`write_text`)
- [x] 12 Neon Colors + Custom Hex Picker & Real-Time Shape Morphing (`morph_shape`)
- [x] **Doctor Strange Mode:** Gesture Physics & Gravity Sandbox (`Earth G / Zero-G / Anti-G`, grab/throw, force push, fist pull, 2-hand black hole & supernova!)
- [x] **7 Face-Locked AR Filters & Accessories** (`crown`, `shades`, gaze-aimed `lasers`, `halo`, `horns`, `cat`, `cyber HUD`)
- [x] **Creative Top-Center Editorial Kinetic Subtitles** (`Syne` + `Playfair Display` italic, synced to `Aoede`)
- [x] **OpenAI "Sky"-Inspired Liquid Voice Orb** + `☁️ Sky Soft` default persona + 24kHz `AnalyserNode`
- [x] Consistent soft female voice lock (`Aoede`, `temperature: 0.55`) & VisionOS-style clean Studio UI
- [x] Optional OpenAI-compatible Auto-Failover Router (`FreeLLMAPI` / `OmniRoute` / `/v1`)
- [ ] Built-in Reel/Video Recorder (`.webm` / `.mp4` with mic + AI voice + FX)
- [ ] 3D VRM Avatar Companion sync & AI Sketch-to-Art image generation

---

## 📄 License

MIT — fork it, remix it, and build something wild.
