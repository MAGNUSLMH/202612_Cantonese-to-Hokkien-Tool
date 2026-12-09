// Cloudflare Pages Function: /api/tts
// Proxies Hokkien text to a Modal TTS FastAPI endpoint.
// Reads URL and secret from environment variables:
//   - env.MODAL_TTS_URL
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

  if (!env || !env.MODAL_TTS_URL) {
    return jsonResponse(
      { error: "MODAL_TTS_URL is not configured in environment variables." },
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

  const rawText = (payload && payload.text) || "";
  const text = String(rawText).trim();

  if (!text) {
    return jsonResponse(
      { error: "Missing 'text' in request body" },
      { status: 400 }
    );
  }

  if (text.length > 150) {
    return jsonResponse(
      { error: "Input too long. Max 150 characters." },
      { status: 400 }
    );
  }

  const upstreamBody = JSON.stringify({
    text,
    voice: "fujian",
  });

  const controller = new AbortController();
  const timeoutMs = 180000; // up to 3 minutes for cold starts
  const timeout = setTimeout(() => controller.abort(), timeoutMs);

  let upstreamResponse;
  try {
    upstreamResponse = await fetch(env.MODAL_TTS_URL, {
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
      ? "TTS upstream request timed out."
      : `Failed to reach Modal TTS upstream: ${err.message}`;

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
        error: `Modal TTS returned HTTP ${status}`,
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
      { error: "Failed to parse JSON from Modal TTS upstream." },
      { status: 502 }
    );
  }

  if (!data || !data.audio_base64) {
    return jsonResponse(
      {
        error: "Upstream response missing 'audio_base64'.",
      },
      { status: 502 }
    );
  }

  // Pass through core fields expected by the frontend.
  const result = {
    input_text: data.input_text || text,
    sample_rate: data.sample_rate || 24000,
    audio_base64: data.audio_base64,
  };

  return jsonResponse(result);
}
