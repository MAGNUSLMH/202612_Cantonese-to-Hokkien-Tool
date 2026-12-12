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