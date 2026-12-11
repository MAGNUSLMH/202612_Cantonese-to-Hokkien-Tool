import modal
import os
import base64
import tempfile
import re
from typing import Optional

import modal
from fastapi import FastAPI, HTTPException, Request
from fastapi.responses import JSONResponse
import torch

app = modal.App("hokkien-asr-service")

# Read the proxy secret from Modal Secrets environment variable
PROXY_SECRET = os.environ.get("MODAL_PROXY_SECRET", "")

# Container image with Qwen3-ASR dependencies
image = modal.Image.debian_slim().pip_install(
    "qwen-asr[vllm]",
    "huggingface_hub",
    "fastapi",
    "torch",
)

# Persistent volumes for vLLM and huggingface caches to avoid recompilation on cold starts
vllm_cache_volume = modal.Volume.from_name("vllm-cache", create_if_missing=True)
hf_cache_volume = modal.Volume.from_name("hf-cache", create_if_missing=True)


@app.cls(
    gpu="L4",
    image=image,
    startup_timeout=600,
    volumes={
        "/root/.cache/vllm": vllm_cache_volume,
        "/root/.cache/huggingface": hf_cache_volume,
    },
)
class HokkienASR:
    @modal.enter()
    def setup(self):
        from huggingface_hub import snapshot_download
        from qwen_asr import Qwen3ASRModel

        # Download only the Qwen3-ASR-WSM-Min/* subfolder from ASLP-lab/WS-Min-ASR
        root = snapshot_download(
            "ASLP-lab/WS-Min-ASR",
            allow_patterns=["Qwen3-ASR-WSM-Min/*"],
        )
        self.engine = Qwen3ASRModel.LLM(
            model=f"{root}/Qwen3-ASR-WSM-Min",
            gpu_memory_utilization=0.4,
            enforce_eager=True,
        )

    def _normalize_hokkien(self, text: str) -> str:
        """Apply Hokkien lexical normalization (same map as ws_min_tts_app.py)."""
        HOKKIEN_REPLACEMENTS = {
            "婆婆": "阿婆",
            "老太太": "阿婆",
            "你們": "恁",
            "我們": "阮",
            "他們": "伊儂",
            "什麼": "啥物",
            "甚麼": "啥物",
            "咩": "啥物",
            "哪裡": "佗位",
            "邊度": "佗位",
            "這裡": "遮",
            "呢度": "遮",
            "那裡": "遐",
            "嗰度": "遐",
            "早上好": "熬早",
            "早安": "熬早",
            "早晨": "熬早",
            "今天": "今仔日",
            "今日": "今仔日",
            "明天": "明仔載",
            "聽日": "明仔載",
            "昨天": "昨昏",
            "尋日": "昨昏",
            "現在": "這馬",
            "依家": "這馬",
            "等一下": "等一下仔",
            "一陣間": "隨陣",
            "下個星期": "後禮拜",
            "下星期": "後禮拜",
            "上個星期": "頂禮拜",
            "吃早餐": "食早頓",
            "食早餐": "食早頓",
            "吃午餐": "食中晝",
            "食晏": "食中晝",
            "吃晚飯": "食暗頓",
            "食飯": "食飯",
            "吃飯": "食飯",
            "喝水": "啉水",
            "飲水": "啉水",
            "喝茶": "啉茶",
            "飲茶": "啉茶",
            "喝湯": "啉湯",
            "飲湯": "啉湯",
            "喝": "啉",
            "飲": "啉",
            "吃": "食",
            "食咗": "食了",
            "飽不飽": "有夠飽無",
            "夠唔夠飽": "有夠飽無",
            "肚子餓": "腹肚枵",
            "肚餓": "腹肚枵",
            "不舒服": "無爽快",
            "唔舒服": "無爽快",
            "有沒有": "有抑無",
            "有冇": "有抑無",
            "沒有": "無",
            "冇": "無",
            "看醫生": "看先生",
            "睇醫生": "看先生",
            "吃藥": "食藥仔",
            "食藥": "食藥仔",
            "穿衣服": "穿衫",
            "著衫": "穿衫",
            "很冷": "足寒",
            "好凍": "足寒",
            "冷": "寒",
            "凍": "寒",
            "很熱": "足熱",
            "好熱": "足熱",
            "累不累": "會忝無",
            "攰唔攰": "會忝無",
            "累": "忝",
            "攰": "忝",
            "休息一下": "歇睏一下",
            "休息下": "歇睏一下",
            "坐下": "坐落來",
            "坐低": "坐落來",
            "慢慢走": "沓沓仔行",
            "慢慢行": "沓沓仔行",
            "小心一點": "細膩咧",
            "小心啲": "細膩咧",
            "不要難過": "毋通鬱卒",
            "唔好唔開心": "毋通鬱卒",
            "不要擔心": "毋免煩惱",
            "唔使擔心": "毋免煩惱",
            "沒關係": "無要緊",
            "唔緊要": "無要緊",
            "聊天": "開講",
            "傾偈": "開講",
            "傾計": "開講",
            "陪你": "陪妳",
            "一起": "做伙",
            "一齊": "做伙",
            "開心": "歡喜",
            "高興": "歡喜",
            "看電視": "看電視",
            "睇電視": "看電視",
            "做運動": "做運動",
            "回家": "轉去厝裡",
            "返屋企": "轉去厝裡",
            "回去": "轉去",
            "返去": "轉去",
            "來了": "來啊",
            "嚟啦": "來啊",
            "想要": "欲",
            "想": "欲",
            "不要": "毋愛",
            "唔好": "毋通",
            "不用": "毋免",
            "唔使": "毋免",
            "知道": "知影",
            "知唔知": "知影無",
            "曉得": "知影",
            "好看": "好睇",
            "好睇": "好睇",
            "很好": "足好",
            "好好": "足好",
            "謝謝": "多謝",
            "唔該": "勞力",
            "再見": "再會",
        }

        sorted_keys = sorted(HOKKIEN_REPLACEMENTS.keys(), key=len, reverse=True)
        pattern = re.compile("|".join(re.escape(k) for k in sorted_keys))
        return pattern.sub(lambda m: HOKKIEN_REPLACEMENTS[m.group(0)], text)

    @modal.asgi_app()
    def web_app(self):
        api = FastAPI(title="Hokkien ASR Service")

        @api.middleware("http")
        async def verify_proxy_secret(request: Request, call_next):
            # Verify X-Proxy-Secret header matches MODAL_PROXY_SECRET
            secret = request.headers.get("X-Proxy-Secret", "")
            if secret != PROXY_SECRET:
                return JSONResponse(
                    {"error": "Unauthorized: Invalid or missing X-Proxy-Secret header"},
                    status_code=401,
                    headers={"Content-Type": "application/json"},
                )
            response = await call_next(request)
            return response

        @api.post("/asr")
        async def asr_endpoint(request: Request):
            import traceback

            try:
                payload = await request.json()
            except Exception:
                raise HTTPException(status_code=400, detail="Invalid JSON body")

            audio_base64 = payload.get("audio_base64", "")
            suffix = payload.get("suffix", ".webm")

            if not audio_base64:
                raise HTTPException(
                    status_code=400, detail="Missing 'audio_base64' in request body"
                )

            # Decode base64 to temp audio file with the given suffix
            try:
                audio_data = base64.b64decode(audio_base64)
            except Exception:
                raise HTTPException(status_code=400, detail="Invalid base64 audio data")

            with tempfile.NamedTemporaryFile(suffix=suffix, delete=False) as tmp:
                tmp.write(audio_data)
                tmp_path = tmp.name

            try:
                # Transcribe using Qwen3-ASR-WSM-Min model
                # Model accepts Hokkien audio directly
                out = self.engine.transcribe(audio=tmp_path, language=None)
                transcript = out[0].text

                # Apply Hokkien normalization to preserve dialect words/phrasing
                hokkien_text = self._normalize_hokkien(transcript)

                # Return exact keys expected by Cloudflare functions/api/asr.js
                return {"mandarin_text": hokkien_text, "detected_language": "zh"}
            except Exception as e:
                raise HTTPException(
                    status_code=500,
                    detail=f"ASR inference failed: {str(e)}",
                )
            finally:
                # Clean up temp file
                try:
                    os.unlink(tmp_path)
                except Exception:
                    pass

        return api