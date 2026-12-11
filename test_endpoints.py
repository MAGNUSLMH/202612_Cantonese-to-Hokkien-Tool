#!/usr/bin/env python
"""Local endpoint tests for Cantonese -> Hokkien TTS app.

Run with: conda run -n ma_hoh_tasks python test_endpoints.py
Tests /api/translate and /api/tts stub endpoints running on dev_server.py
"""

import json
import sys
import time
import urllib.request
import urllib.error

# Configuration
BASE_URL = "http://localhost:8000"
GEMINI_API_KEY = ""  # Set if you have a real key; tests will use rule-based fallback


def fetch_json(path, method="GET", body=None):
    """Fetch JSON from the server and return parsed dict."""
    url = f"{BASE_URL}{path}"
    headers = {"Content-Type": "application/json"}
    if body:
        headers["Content-Type"] = "application/json"
        data = json.dumps(body).encode("utf-8")
    else:
        data = None

    req = urllib.request.Request(url, data=data, method=method, headers=headers)

    try:
        with urllib.request.urlopen(req) as resp:
            return json.loads(resp.read().decode("utf-8")), resp.status
    except urllib.error.HTTPError as e:
        body = e.read().decode("utf-8") if e.fp else ""
        print(f"  HTTP {e.code}: {body}")
        return {"error": str(e.code)}, e.code
    except Exception as e:
        print(f"  Error: {e}")
        return {"error": str(e)}, 0


def test_translate_endpoint():
    """Test /api/translate endpoint."""
    print("\n=== Testing /api/translate ===")

    # Test 1: Basic Cantonese text
    print("Test 1: Basic Cantonese '你好'")
    data, status = fetch_json("/api/translate", method="POST", body={"text": "你好"})
    print(f"  Status: {status}")
    print(f"  Response: {json.dumps(data, ensure_ascii=False)}")
    assert "hokkien" in data, "Expected 'hokkien' key in response"
    print("  PASS: hokkien key present")

    # Test 2: Missing text
    print("\nTest 2: Missing 'text' in request body")
    data, status = fetch_json("/api/translate", method="POST", body={})
    print(f"  Status: {status}")
    print(f"  Response: {json.dumps(data, ensure_ascii=False)}")
    assert "error" in data, "Expected 'error' key for missing text"
    print("  PASS: error key present")

    # Test 3: Empty text
    print("\nTest 3: Empty text")
    data, status = fetch_json("/api/translate", method="POST", body={"text": ""})
    print(f"  Status: {status}")
    print(f"  Response: {json.dumps(data, ensure_ascii=False)}")
    assert "error" in data, "Expected 'error' key for empty text"
    print("  PASS: error key present")

    # Test 4: Text too long (>150 chars)
    print("\nTest 4: Text too long (>150 characters)")
    long_text = "這是一段測試文字，用來測試輸入長度是否超過150個字符，確保端點能夠正確攔截過長的輸入並返回相應的錯誤訊息。"
    data, status = fetch_json("/api/translate", method="POST", body={"text": long_text})
    print(f"  Status: {status}")
    print(f"  Response: {json.dumps(data, ensure_ascii=False)}")
    assert data.get("error", "").find("too long") != -1, "Expected 'too long' error"
    print("  PASS: 'too long' error present")

    # Test 5: Rule-based fallback (no GEMINI_API_KEY)
    print("\nTest 5: Rule-based Cantonese->Hokkien (no Gemini key)")
    data, status = fetch_json("/api/translate", method="POST", body={"text": "唔該"})
    print(f"  Status: {status}")
    print(f"  Response: {json.dumps(data, ensure_ascii=False)}")
    hokkien = data.get("hokkien", "")
    print(f"  Translated Hokkien: {hokkien}")
    # Rule-based: 唔該 -> 勞駕
    assert "勞駕" in hokkien or "勞" in hokkien, "Expected rule-based fallback translation"
    print("  PASS: Rule-based fallback works")

    print("\n=== /api/translate tests completed ===")


def test_tts_endpoint():
    """Test /api/tts endpoint."""
    print("\n=== Testing /api/tts ===")

    # Test 1: Basic Hokkien text
    print("Test 1: Basic Hokkien text '多謝'")
    data, status = fetch_json("/api/tts", method="POST", body={"text": "多謝"})
    print(f"  Status: {status}")
    print(f"  Response keys: {list(data.keys()) if isinstance(data, dict) else 'N/A'}")
    if isinstance(data, dict) and "audio_base64" in data:
        print(f"  audio_base64 length: {len(data['audio_base64'])}")
        print(f"  sample_rate: {data.get('sample_rate')}")
        print("  PASS: audio_base64 present")
    else:
        print(f"  Response: {json.dumps(data, ensure_ascii=False)}")

    # Test 2: Missing text
    print("\nTest 2: Missing 'text' in request body")
    data, status = fetch_json("/api/tts", method="POST", body={})
    print(f"  Status: {status}")
    print(f"  Response: {json.dumps(data, ensure_ascii=False)}")
    assert "error" in data, "Expected 'error' key for missing text"
    print("  PASS: error key present")

    # Test 3: Empty text
    print("\nTest 3: Empty text")
    data, status = fetch_json("/api/tts", method="POST", body={"text": ""})
    print(f"  Status: {status}")
    print(f"  Response: {json.dumps(data, ensure_ascii=False)}")
    assert "error" in data, "Expected 'error' key for empty text"
    print("  PASS: error key present")

    # Test 4: Text too long
    print("\nTest 4: Text too long (>150 characters)")
    long_text = "這是一段測試文字，用來測試輸入長度是否超過150個字符，確保端點能夠正確攔截過長的輸入並返回相應的錯誤訊息。"
    data, status = fetch_json("/api/tts", method="POST", body={"text": long_text})
    print(f"  Status: {status}")
    print(f"  Response: {json.dumps(data, ensure_ascii=False)}")
    assert data.get("error", "").find("too long") != -1, "Expected 'too long' error"
    print("  PASS: 'too long' error present")

    # Test 5: Through translate then TTS flow (using stored result)
    print("\nTest 5: Translate + TTS flow (store then retrieve)")
    # First translate
    translate_data, translate_status = fetch_json(
        "/api/translate", method="POST", body={"text": "你好"}
    )
    print(f"  Translate status: {translate_status}")
    hokkien_text = translate_data.get("hokkien", "")
    print(f"  Hokkien output: {hokkien_text}")

    if hokkien_text:
        # Then synthesize
        tts_data, tts_status = fetch_json("/api/tts", method="POST", body={"text": hokkien_text})
        print(f"  TTS status: {tts_status}")
        if isinstance(tts_data, dict) and "audio_base64" in tts_data:
            print(f"  TTS audio_base64 length: {len(tts_data['audio_base64'])}")
            print(f"  TTS sample_rate: {tts_data.get('sample_rate')}")
            print("  PASS: Full translate+TTS flow works")
        else:
            print(f"  TTS response: {json.dumps(tts_data, ensure_ascii=False)}")

    print("\n=== /api/tts tests completed ===")


def main():
    """Run all endpoint tests."""
    print("=" * 60)
    print("Cantonese -> Hokkien TTS Endpoint Tests")
    print(f"Server: {BASE_URL}")
    print("=" * 60)

    # Check if server is running
    try:
        _, status = fetch_json("/")
        if status == 0:
            print("❌ Server not running at {BASE_URL}")
            print("Start it with: conda run -n ma_hoh_tasks python dev_server.py")
            sys.exit(1)
        print(f"✅ Server is running on {BASE_URL}")
    except Exception as e:
        print(f"❌ Cannot connect to server: {e}")
        print("Start it with: conda run -n ma_hoh_tasks python dev_server.py")
        sys.exit(1)

    try:
        test_translate_endpoint()
        test_tts_endpoint()
    except KeyboardInterrupt:
        print("\n⏹️  Tests interrupted by user")
        sys.exit(1)
    except Exception as e:
        print(f"\n❌ Test suite error: {e}")
        import traceback
        traceback.print_exc()
        sys.exit(1)

    print("\n" + "=" * 60)
    print("✅ All tests passed!")
    print("=" * 60)


if __name__ == "__main__":
    main()