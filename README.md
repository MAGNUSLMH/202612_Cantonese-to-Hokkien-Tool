# Cantonese → Hokkien TTS

A web app that captures Cantonese speech, translates it to Fujian Hokkien, and synthesizes speech via Modal GPU.

# Quick Start

conda run -n ma_hoh_tasks python dev_server.py
Visit http://localhost:8000

Set Cloudflare vars for full functionality:
MODAL_TTS_URL, MODAL_ASR_URL, MODAL_PROXY_SECRET, GEMINI_API_KEY

Online deployment (v1.0): https://main.cantonese-hokkien-tts-app.pages.dev/

# Pages

- Page 1: Record or type Cantonese (Web Speech API) → translate (Written Cantonese -> Written Min, Gemini) → Hokkien TTS(WenetSpeech-Min Text-to-Speech, Modal.com)
- Page 2: Record Hokkien speech (Web MediaRecorder API) → ASR (Qwen3 Automatic Speech Recognition – WenetSpeech-Min, Modal.com) → translate to Cantonese (Written Min -> Written Cantonese, Gemini) → TTS (Web SpeechSynthesis)

# Files

- app/ — frontend (HTML/JS/CSS)
- functions/api/ — Cloudflare functions (translate, tts, asr)
- wrangler.toml — deployment config with environment variables