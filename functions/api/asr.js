// Cloudflare Pages Function: /api/asr
// Proxies Hokkien audio to a Modal ASR FastAPI endpoint for transcription.
// Reads URL and secret from environment variables:
//   - env.MODAL_ASR_URL
//   - env.MODAL_PROXY_SECRET

function corsHeaders() {
  return {
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type, Authorization, X-Requested-With",
  };
}

function jsonResponse(body, init = {}) {
  const headers = {
    "Content-Type": "application/json; charset=utf-8",
    ...corsHeaders(),
    ...(init.headers || {}),
  };
  const status = init.status || 200;
  return new Response(JSON.stringify(body), { status, headers });
}

function handleOptions() {
  return new Response(null, {
    status: 204,
    headers: corsHeaders(),
  });
}

export async function onRequest(context) {
  const { request, env } = context;

  if (request.method === "OPTIONS") {
    return handleOptions();
  }

  if (request.method !== "POST") {
    return jsonResponse(
      { error: "Method not allowed" },
      { status: 405 }
    );
  }

  if (!env || !env.MODAL_ASR_URL) {
    return jsonResponse(
      { error: "MODAL_ASR_URL is not configured in environment variables." },
      { status: 500 }
    );
  }

  if (!env.MODAL_PROXY_SECRET) {
    return jsonResponse(
      { error: "MODAL_PROXY_SECRET is not configured in environment variables." },
      { status: 500 }
    );
  }

  let payload;
  try {
    payload = await request.json();
  } catch (err) {
    return jsonResponse(
      { error: "Invalid JSON body" },
      { status: 400 }
    );
  }

  const audioBase64 = (payload && payload.audio_base64) || "";
  const suffix = (payload && payload.suffix) || ".webm";

  if (!audioBase64) {
    return jsonResponse(
      { error: "Missing 'audio_base64' in request body" },
      { status: 400 }
    );
  }

  if (!suffix) {
    return jsonResponse(
      { error: "Missing 'suffix' in request body" },
      { status: 400 }
    );
  }

  const upstreamBody = JSON.stringify({
    audio_base64,
    suffix,
  });

  const controller = new AbortController();
  const timeoutMs = 30000; // 30 seconds for ASR inference
  const timeout = setTimeout(() => controller.abort(), timeoutMs);

  let upstreamResponse;
  try {
    upstreamResponse = await fetch(env.MODAL_ASR_URL, {
      method: "POST",
      headers: {
        "Content-Type": "application/json; charset=utf-8",
        "X-Proxy-Secret": env.MODAL_PROXY_SECRET,
      },
      body: upstreamBody,
      signal: controller.signal,
    });
  } catch (err) {
    clearTimeout(timeout);

    const message = err.name === "AbortError"
      ? "ASR upstream request timed out."
      : `Failed to reach Modal ASR upstream: ${err.message}`;

    return jsonResponse(
      { error: message },
      { status: 504 }
    );
  }

  clearTimeout(timeout);

  if (!upstreamResponse.ok) {
    const status = upstreamResponse.status;
    let upstreamText = "";
    try {
      upstreamText = await upstreamResponse.text();
    } catch (_err) {
      // ignore
    }

    return jsonResponse(
      {
        error: `Modal ASR returned HTTP ${status}`,
        details: upstreamText ? upstreamText.slice(0, 500) : undefined,
      },
      { status: status === 502 || status === 504 ? 502 : 500 }
    );
  }

  let data;
  try {
    data = await upstreamResponse.json();
  } catch (err) {
    return jsonResponse(
      { error: "Failed to parse JSON from Modal ASR upstream." },
      { status: 502 }
    );
  }

  if (!data || !data.mandarin_text) {
    return jsonResponse(
      {
        error: "Upstream response missing 'mandarin_text'.",
        detected_language: data?.detected_language || undefined,
      },
      { status: 502 }
    );
  }

  const result = {
    mandarin_text: data.mandarin_text,
    detected_language: data.detected_language || "zh",
  };

  return jsonResponse(result);
}