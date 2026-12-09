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
├── index.html                 # Main web UI (recording, textarea, audio player)
├── styles.css                 # Dark, high-contrast, responsive styling
├── app.js                     # Client logic (Web Speech API, AudioContext, API calls)
├── wrangler.toml              # Cloudflare Pages & Workers deployment config
├── functions/api/
│   ├── translate.js           # Cloudflare Function: Rule-based Cantonese -> Hokkien mapping
│   └── tts.js                 # Cloudflare Function: Proxies requests to Modal TTS with auth headers
├── dev_server.py              # Local testing Python server (serves static files + stub APIs)
├── test_endpoints.py          # Python unit/endpoint tests for dev_server
└── setup/
    └── ws_min_tts_app.py      # Modal deployment script for the Fujian Hokkien TTS engine
```

---

## 3. Endpoints & Data Flow

1. **Client Audio/Text Capture:**
   - Uses browser `webkitSpeechRecognition` / `SpeechRecognition` configured for `zh-HK`.
   - Supports manual text entry fallback. Textarea always reflects only the latest full sentence.
2. **Translation (`POST /api/translate`):**
   - Cloudflare Pages Function at `functions/api/translate.js`.
   - Receives `{ "text": "<Cantonese>" }`, max length 150 characters.
   - Applies colloquial Fujian Hokkien Hanzi lexical mapping.
3. **TTS Synthesis (`POST /api/tts`):**
   - Cloudflare Pages Function at `functions/api/tts.js`.
   - Proxies `{ "text": "<Hokkien>", "voice": "fujian" }` to `MODAL_TTS_URL`.
   - Injects `X-Proxy-Secret: MODAL_PROXY_SECRET`.
   - Returns `{ "audio_base64": "<base64_wav>", "sample_rate": 24000 }`.
   - Audio decoded to `Blob` in `app.js` and played via HTML5 `<audio>`.

---

## 4. Configuration & Secrets

### Cloudflare Environment Variables / Secrets:
- `MODAL_TTS_URL`: Modal FastAPI `/synthesize` URL.
- `MODAL_PROXY_SECRET`: Shared secret header (`X-Proxy-Secret`) for authenticating with Modal.
- `GEMINI_API_KEY`: API key for the Gemini-based Cantonese → Xiamen Hokkien translation.

To set secrets for Cloudflare Pages production:
```bash
npx wrangler pages secret put MODAL_PROXY_SECRET --project-name cantonese-hokkien-tts-app
npx wrangler pages secret put MODAL_TTS_URL --project-name cantonese-hokkien-tts-app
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
