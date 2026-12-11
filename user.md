---
name: user-deployment-testing
description: User profile with deployment and testing steps for the Hokkien TTS app
metadata:
  type: user
---

**Deployment steps:**
1. Set Cloudflare secrets: `MODAL_TTS_URL`, `MODAL_PROXY_SECRET`, `GEMINI_API_KEY`
2. Create `.dev.vars` with `GEMINI_API_KEY=your_key` for local dev
3. Run `npx wrangler pages dev .` for local development
4. Run `npx wrangler pages deploy . --project-name cantonese-hokkien-tts-app` for production
5. Ensure Modal ASR URL env var `MODAL_ASR_URL` is set for senior→staff ASR flow

**Testing steps:**
1. `conda run -n ma_hoh_tasks python dev_server.py` — serves at http://localhost:8000
2. `conda run -n ma_hoh_tasks python test_endpoints.py` — validates /api/translate and /api/tts
3. Test Cantonese speech → translation → TTS audio output
4. Test Minnan recording → `/api/asr` → Mandarin text display
5. Verify bilingual labels (Traditional Chinese + English) and accessibility attributes