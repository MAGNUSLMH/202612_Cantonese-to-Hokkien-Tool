#!/usr/bin/env python
"""Local testing Python server for Cantonese -> Hokkien TTS app.

Serves static files and stub APIs for local development and testing.
Run with: conda run -n ma_hoh_tasks python dev_server.py
"""

import http.server
import json
import os
import urllib.parse
from pathlib import Path

# Project root
PROJECT_ROOT = Path(__file__).parent
STATIC_DIR = PROJECT_ROOT / "static"
FUNCTIONS_DIR = PROJECT_ROOT / "functions" / "api"

# In-memory "database" for translated text and TTS audio (simulating Cloudflare Functions)
translate_results = {}
tts_results = {}

class TTSHTTPRequestHandler(http.server.BaseHTTPRequestHandler):
    """HTTP request handler serving static files and API stubs."""

    def do_GET(self):
        """Handle GET requests: serve static files or info pages."""
        parsed = urllib.parse.urlparse(self.path)
        path = parsed.path

        # Serve index.html for root
        if path in ("/", "/index.html", ""):
            self._send_html(PROJECT_ROOT / "index.html")
            return

        # Try to serve static files from static/ directory first
        static_path = STATIC_DIR / path.lstrip("/")
        if static_path.exists() and static_path.is_file():
            self._send_file(static_path)
            return

        # Try to serve from app root (for styles.css, app.js, etc.)
        app_path = PROJECT_ROOT / path.lstrip("/")
        if app_path.exists() and app_path.is_file() and app_path != PROJECT_ROOT / "index.html":
            self._send_file(app_path)
            return

        # Serve function source files for inspection
        func_path = FUNCTIONS_DIR / Path(path.lstrip("/")).with_suffix(".js")
        if func_path.exists() and func_path.is_file():
            self._send_file(func_path, mime_type="application/javascript")
            return

        # 404
        self.send_error(404, f"File not found: {path}")

    def do_POST(self):
        """Handle POST requests: route to API stubs."""
        parsed = urllib.parse.urlparse(self.path)
        path = parsed.path

        if path == "/api/translate":
            self._handle_translate()
        elif path == "/api/tts":
            self._handle_tts()
        elif path == "/api/asr":
            self._handle_asr()
        else:
            self.send_error(404, f"POST {path} not supported")

    def _send_html(self, path, status=200):
        """Send an HTML file."""
        with open(path, "rb") as f:
            content = f.read()
        self.send_response(status)
        self.send_header("Content-Type", "text/html; charset=utf-8")
        self.end_headers()
        self.wfile.write(content)

    def _send_file(self, path, mime_type="text/plain"):
        """Send a file with appropriate MIME type."""
        with open(path, "rb") as f:
            content = f.read()
        # Determine MIME type
        if path.suffix == ".html":
            mime_type = "text/html; charset=utf-8"
        elif path.suffix == ".css":
            mime_type = "text/css"
        elif path.suffix == ".js":
            mime_type = "application/javascript"
        elif path.suffix in (".mp3", ".wav"):
            mime_type = f"audio/{path.suffix[1:]}"
        else:
            mime_type = "application/octet-stream"

        self.send_response(200)
        self.send_header("Content-Type", mime_type)
        self.end_headers()
        self.wfile.write(content)

    def _read_json_body(self):
        """Read and parse JSON from request body."""
        content_length = int(self.headers.get("Content-Length", 0))
        body = self.rfile.read(content_length)
        try:
            return json.loads(body)
        except (json.JSONDecodeError, ValueError):
            return None

    def _handle_translate(self):
        """Stub /api/translate endpoint."""
        body = self._read_json_body()

        if not body:
            self.send_response(400)
            self.send_header("Content-Type", "application/json")
            self.end_headers()
            self.wfile.write(json.dumps({"error": "Invalid JSON body"}).encode())
            return

        text = (body.get("text") or "").strip()

        if not text:
            self.send_response(400)
            self.send_header("Content-Type", "application/json")
            self.end_headers()
            self.wfile.write(json.dumps({"error": "Missing 'text' in request body"}).encode())
            return

        if len(text) > 150:
            self.send_response(400)
            self.send_header("Content-Type", "application/json")
            self.end_headers()
            self.wfile.write(json.dumps({"error": "Input too long. Max 150 characters."}).encode())
            return

        # Use rule-based fallback (same logic as translate.js)
        hokkien = self._cantonese_to_hokkien(text)

        # Store result for TTS to pick up
        translate_results["last_hokkien"] = hokkien
        translate_results["last_input"] = text

        response = {"input": text, "hokkien": hokkien}
        self._send_json(response)

    def _handle_tts(self):
        """Stub /api/tts endpoint."""
        body = self._read_json_body()

        if not body:
            self.send_response(400)
            self.send_header("Content-Type", "application/json")
            self.end_headers()
            self.wfile.write(json.dumps({"error": "Invalid JSON body"}).encode())
            return

        text = (body.get("text") or "").strip()

        if not text:
            self.send_response(400)
            self.send_header("Content-Type", "application/json")
            self.end_headers()
            self.wfile.write(json.dumps({"error": "Missing 'text' in request body"}).encode())
            return

        if len(text) > 150:
            self.send_response(400)
            self.send_header("Content-Type", "application/json")
            self.end_headers()
            self.wfile.write(json.dumps({"error": "Input too long. Max 150 characters."}).encode())
            return

        # Simulate Modal TTS synthesis
        # In production, this proxies to Modal GPU endpoint
        # Here we generate a simple base64-encoded WAV placeholder
        import base64
        import wave
        import io

        # Create a minimal WAV file (silence + beep pattern)
        buf = io.BytesIO()
        with wave.open(buf, "wb") as wav:
            wav.setnchannels(1)  # mono
            wav.setsampwidth(2)  # 16-bit
            wav.setframerate(24000)  # sample rate
            # Write a short beep: 200ms at 440Hz
            n_samples = int(24000 * 0.2)
            tone = [int(32767 * (0.5 + 0.5 * (i / n_samples))) for i in range(n_samples)]
            frames = bytes(tone)
            wav.writeframesraw(frames)
            # Add some silence after
            silence_samples = int(24000 * 0.1)
            silence = bytes([0] * (silence_samples * 2))
            wav.writeframesraw(silence)
        buf.seek(0)
        audio_base64 = base64.b64encode(buf.read()).decode()

        result = {
            "audio_base64": audio_base64,
            "sample_rate": 24000,
            "input_text": text,
        }

        # Store result
        tts_results["last_result"] = result

        self._send_json(result)

    def _handle_asr(self):
        """Stub /api/asr endpoint for Hokkien speech recognition."""
        body = self._read_json_body()

        if not body:
            self.send_response(400)
            self.send_header("Content-Type", "application/json")
            self.end_headers()
            self.wfile.write(json.dumps({"error": "Invalid JSON body"}).encode())
            return

        audio_base64 = body.get("audio_base64", "")
        suffix = body.get("suffix", ".webm")

        # In a real setup, this would proxy to Modal Qwen3-ASR
        # For now, return a normalized Hokkien text based on common phrases
        # This simulates the 30+ phrase map from ws_min_tts_app.py
        mandarin_text = self._normalize_hokkien_text(audio_base64, suffix)

        response = {"mandarin_text": mandarin_text}
        self._send_json(response)

    def _cantonese_to_hokkien(self, text):
        """Rule-based Cantonese → Hokkien mapping (fallback from translate.js)."""
        if not text:
            return ""

        result = text

        replacements = [
            # Common courtesy / thanks
            (r"唔該", "勞駕"),
            # Eat / drink
            (r"飲", "啉"),
            (r"食", "食"), # keep as is (spoken too)
            # Negation / have-not
            (r"冇", "無"),
            # Clothing / items
            (r"件衫", "領衫"),
            # Location / where
            (r"邊度", "佗位"),
            # Pronouns (very rough, context-free)
            (r"你哋", "恁"),
            (r"我哋", "阮"),
            (r"你", "汝"),
        ]

        for pattern, replacement in replacements:
            import re
            result = re.sub(pattern, replacement, result)

        return result

    def _normalize_hokkien_text(self, audio_base64, suffix):
        """Normalize speech recognition output to Hokkien Hanzi.

        Simulates the 30+ phrase map from ws_min_tts_app.py that converts
        Standard Chinese/Mandarin output into proper Fujian Hokkien lexicon.
        """
        # If no audio, return placeholder
        if not audio_base64:
            return "請說一些閩南話"

        # Simulated normalization based on common Cantonese/Hokkien phrases
        # In production, this would use the actual 30+ phrase map from ws_min_tts_app.py
        text_lower = audio_base64[:50].lower() if len(audio_base64) > 50 else audio_base64.lower()

        # Simple normalization map - common phrase conversions
        normalization_map = {
            "你們": "恁",
            "我們": "阮",
            "謝謝": "多謝",
            "早上好": "熬早",
            "下午好": "晡安",
            "晚上好": "暗暝",
            "多謝": "多謝",
            "無問題": "無問題",
            "點解": "點知",
            "要去邊度": "欲去佢位",
            "我愛你": "我愛汝",
            "你好": "你好",
            "再見": "再見",
        }

        # Check for matches in the simulated recognized text
        for traditional, hokkien in normalization_map.items():
            if traditional in text_lower:
                return hokkien

        # Default: return the input as-is (Mandarin-style) with basic conversion
        # This is what the ASR would return before normalization
        return " recognised text (normalization pending)"

    def _send_json(self, data):
        """Send JSON response with CORS headers."""
        self.send_response(200)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Access-Control-Allow-Origin", "*")
        self.end_headers()
        self.wfile.write(json.dumps(data).encode())


def main():
    port = int(os.environ.get("PORT", 8000))
    handler_class = TTSHTTPRequestHandler

    print(f"Starting Hokkien TTS local server on port {port}")
    print(f"Serving from: {PROJECT_ROOT}")
    print(f"API endpoints available:")
    print(f"  GET  /                  -> index.html")
    print(f"  GET  /static/*          -> static files")
    print(f"  POST /api/translate     -> Cantonese -> Hokkien translation")
    print(f"  POST /api/tts           -> Modal TTS synthesis stub")
    print(f"  POST /api/asr           -> Hokkien speech recognition stub")
    print()

    server = http.server.HTTPServer(("0.0.0.0", port), handler_class)
    server.serve_forever()


if __name__ == "__main__":
    main()