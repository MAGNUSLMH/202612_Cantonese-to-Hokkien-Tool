# Project Overview: Cantonese to Fujian Hokkien TTS

A responsive, mobile-first web application hosted on **Cloudflare Pages** that captures Cantonese speech (`zh-HK`), translates it into colloquial Mainland Fujian Hokkien text, and synthesizes speech via a remote **Modal GPU** endpoint (`ws_min_tts`).

---

## 1. Environment & Python Rules
- **Designated Conda Environment:** `ma_hoh_tasks`
- Always run local Python scripts using:
  ```bash
  conda run -n ma_hoh_tasks python <script>.py
  ```

---

## 2. Architecture & File Structure

```
app/
├── index.html                 # Main web UI (2-page interface: Cantonese→Hokkien & Hokkien→Cantonese)
├── styles.css                 # Light paper-yellow theme, responsive styling; dark theme planned
├── app.js                     # Client logic (Web Speech API, AudioContext, API calls, 2-page navigation)
├── wrangler.toml              # Cloudflare Pages & Workers deployment config
├── functions/api/
│   ├── translate.js           # Cloudflare Function: Gemini + rule-based Cantonese ⇄ Hokkien mapping
│   ├── tts.js                 # Cloudflare Function: Proxies requests to Modal TTS with auth headers
│   └── asr.js                 # Cloudflare Function: Proxies audio to Modal ASR for Hokkien transcription
├── dev_server.py              # Local testing Python server (serves static files + stub APIs)
├── test_endpoints.py          # Python unit/endpoint tests for dev_server
└── setup/
    ├── qwen3-asr-wsm-min_app.py      # Modal Qwen3-ASR-WSM-Min deployment for Hokkien speech recognition
    └── ws_min_tts_app.py      # Modal deployment script for the Fujian Hokkien TTS engine
```

---

## 3. Endpoints & Data Flow

### 3.1 Client Audio/Text Capture
- **Page 1 (Cantonese → Hokkien):** Uses browser `webkitSpeechRecognition` / `SpeechRecognition` configured for `zh-HK`. "Start and stop ON PRESS" interaction (not continuous). Manual text entry fallback via textarea.
- **Page 2 (Hokkien → Cantonese):** Captures audio via `MediaRecorder`, sends to `/api/asr` for Hokkien transcription, then translates to Cantonese and synthesizes via browser TTS or Modal TTS.
- **Textarea** always reflects only the latest full sentence.

### 3.2 Translation (`POST /api/translate`)
- Cloudflare Pages Function at `functions/api/translate.js`.
- Receives `{ "text": "<Cantonese>" | { "text": "<Hokkien>", "direction": "nan_to_yue" | "yue_to_nan" } }`, max length 150 characters.
- Primary: Calls Gemini API (via `GEMINI_API_KEY` env var) for Cantonese ⇄ Xiamen Hokkien translation.
- Fallback: Rule-based mapping when Gemini is unavailable or rate-limited.
- Direction detection: `nan_to_yue` (Cantonese → Hokkien) or `yue_to_nan` (Hokkien → Cantonese).
- Returns `{ translated_text, hokkien, cantonese, direction, input }`.

### 3.3 TTS Synthesis (`POST /api/tts`)
- Cloudflare Pages Function at `functions/api/tts.js`.
- Proxies `{ "text": "<Hokkien>", "voice": "fujian" }` to `MODAL_TTS_URL`.
- Injects `X-Proxy-Secret: MODAL_PROXY_SECRET`.
- Returns `{ audio_base64, sample_rate, input_text }`.
- Audio decoded to `Blob` in `app.js` and played via HTML5 `<audio>`.
- Also supports ElevenLabs via `/api/elevenlabs` (currently commented out).

### 3.4 ASR — Hokkien Speech Recognition (`POST /api/asr`)
- Cloudflare Pages Function at `functions/api/asr.js`.
- Receives `{ "audio_base64": "<base64>", "suffix": ".webm" }` (or `.ogg`, `.m4a`).
- Proxies to Modal ASR endpoint (`MODAL_ASR_URL`) with `X-Proxy-Secret` header.
- **Fallback:** When Modal ASR env vars are not configured, applies rule-based Hokkien fallback mapping for common phrases (e.g., `你們` → `恁`, `我們` → `阮`, `謝謝` → `多謝`, `早上好` → `熬早`).
- Returns `{ mandarin_text, detected_language }`.
- Environment variables required: `MODAL_ASR_URL`, `MODAL_PROXY_SECRET`.

### 3.5 Data Flow Summary

**Page 1 — Cantonese → Hokkien → TTS:**
1. User records or types Cantonese text → `/api/translate` → Hokkien text displayed
2. Hokkien text → `/api/tts` → Modal TTS → audio played

**Page 2 — Hokkien → Cantonese (Full Circle):**
1. User records Hokkien speech via microphone → `MediaRecorder` → audio chunks
2. Audio → `/api/asr` → Hokkien-normalized Mandarin text displayed
3. Mandarin text → `/api/translate` (with `direction: "nan_to_yue"`) → Cantonese text displayed
4. Cantonese text → browser `speechSynthesis` → Cantonese audio played

---

## 4. Configuration & Secrets

### Cloudflare Environment Variables / Secrets:
- `MODAL_TTS_URL`: Modal FastAPI `/synthesize` URL.
- `MODAL_PROXY_SECRET`: Shared secret header (`X-Proxy-Secret`) for authenticating with Modal.
- `MODAL_ASR_URL`: Modal ASR endpoint URL.
- `GEMINI_API_KEY`: API key for the Gemini-based Cantonese ⇄ Xiamen Hokkien translation.
- `ELEVENLABS_API_KEY`: API key for ElevenLabs TTS (placeholder; currently disabled).

To set secrets for Cloudflare Pages production:
```bash
npx wrangler pages secret put MODAL_PROXY_SECRET --project-name cantonese-hokkien-tts-app
npx wrangler pages secret put MODAL_TTS_URL --project-name cantonese-hokkien-tts-app
npx wrangler pages secret put MODAL_ASR_URL --project-name cantonese-hokkien-tts-app
npx wrangler pages secret put GEMINI_API_KEY --project-name cantonese-hokkien-tts-app
```

For local development (e.g. `npx wrangler pages dev .`), create a `.dev.vars` file:
```bash
echo GEMINI_API_KEY=your_gemini_api_key_here >> .dev.vars
```
Or copy `.dev.vars.example` to `.dev.vars` and fill in your key.

---

## 5. Running & Testing

- **Local Python Stub Server:**
  ```bash
  conda run -n ma_hoh_tasks python dev_server.py
  # Serves at http://localhost:8000
  ```
- **Local Endpoint Tests:**
  ```bash
  conda run -n ma_hoh_tasks python test_endpoints.py
  ```
- **Cloudflare Pages Local Dev:**
  ```bash
  npx wrangler pages dev .
  ```
- **Cloudflare Pages Deployment:**
  ```bash
  npx wrangler pages deploy . --project-name cantonese-hokkien-tts-app
  ```

### Test Endpoints
The `test_endpoints.py` script tests `/api/translate` and `/api/tts` endpoints. It uses rule-based fallback when no `GEMINI_API_KEY` is set.

---

## 6. ASR Models & Features

### 6.1 Page 1 — Cantonese Speech Recognition (Web Speech API)
- **Method:** Browser's native `SpeechRecognition` / `webkitSpeechRecognition` with `lang: "zh-HK"`
- **Endpoint:** None — runs entirely in the browser
- **Output:** Cantonese text displayed under the input textarea
- **Behavior:** "Start and stop ON PRESS" interaction (not continuous listening)
- **Fallback:** If Web Speech API is unavailable, users can manually type Cantonese text
- **Environment:** No Modal ASR variables needed for this path

### 6.2 Page 2 — Hokkien Speech Recognition (Modal ASR)
- **Endpoint:** `POST /api/asr` — Cloudflare function proxies to Modal
- **Request:** `{ "audio_base64": "<base64>", "suffix": ".webm" }` (also supports `.ogg`, `.m4a`)
- **Response:** `{ "mandarin_text": "<Hokkien-normalized text>" }`
- **Hokkien normalization:** Rule-based phrase map converts Mandarin output into proper Fujian Hokkien lexicon (e.g., `你們` → `恁`, `我們` → `阮`, `謝謝` → `多謝`, `早上好` → `熬早`, etc.)
- **Fallback:** When `MODAL_ASR_URL` / `MODAL_PROXY_SECRET` are not configured, uses rule-based mapping for common phrases
- **Environment variables required:**
  - `MODAL_ASR_URL`: Modal ASR endpoint URL
  - `MODAL_PROXY_SECRET`: Shared secret for Modal authentication (`X-Proxy-Secret` header)
- **Frontend integration:** `app.js` → `startMinnanRecording()` / recorder calls `/api/asr`, receives `mandarin_text` (Hokkien-normalized), displays in transcription area

### 6.3 Voice Gender Selection (Cantonese TTS)
- User can select male or female voice via the voice gender selector on Page 2
- Controls `speakCantoneseBrowser()` voice selection in `app.js`
- Voices filtered by `zh-HK` language tag and name patterns (`wanlung`/`danny`/male, `hiu`/`sin-ji`/`tracy`/female)
- Preference persisted locally but reset on new session

### 6.4 Volume Control
- Adjustable volume via range slider and label buttons ( levels: 輕/0.4, 正常/0.5, 大聲/0.75, 響亮/0.9 )
- Default: 正常 (index 1 → 0.5)
- Persisted to `localStorage` as `hokkien_tts_volume_level`
- Applies to both Page 1 (Modal TTS) and Page 2 (browser Cantonese TTS) audio players

### 6.5 Page Navigation
- Horizontal swipe/click navigation between Page 1 (Cantonese→Hokkien) and Page 2 (Hokkien→Cantonese)
- Header color transitions: sky blue (Page 1) → violet (Page 2)
- Keyboard arrow buttons and swipe gestures supported
- Page state (index, volume, voice gender) maintained across navigation

### 6.11 ElevenLabs TTS (Commented Out)
- `/api/elevenlabs` function exists in `functions/api/elevenlabs.js` (currently deleted/placeholder)
- Re-enable when ElevenLabs plan upgrades by passing `voice_id`, `model_id`, and `output_format`
- Disabled via code comment in `app.js` `synthesizeElevenLabs()` function
