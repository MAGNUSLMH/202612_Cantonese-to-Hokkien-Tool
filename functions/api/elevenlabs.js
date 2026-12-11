// Cloudflare Pages Function: /api/elevenlabs
function corsHeaders() {
  return {
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type, Authorization, X-Requested-With",
  };
}

function jsonResponse(body, init = {}) {
  return new Response(JSON.stringify(body), {
    status: init.status || 200,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      ...corsHeaders(),
      ...(init.headers || {}),
    },
  });
}

function arrayBufferToBase64(buffer) {
  const bytes = new Uint8Array(buffer);
  let binary = "";
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode.apply(null, bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

export async function onRequest(context) {
  const { request, env } = context;

  if (request.method === "OPTIONS") {
    return new Response(null, { status: 204, headers: corsHeaders() });
  }
  if (request.method !== "POST") {
    return jsonResponse({ error: "Method not allowed" }, { status: 405 });
  }
  if (!env?.ELEVENLABS_API_KEY) {
    return jsonResponse({ error: "ELEVENLABS_API_KEY is not configured." }, { status: 500 });
  }

  let payload;
  try {
    payload = await request.json();
  } catch {
    return jsonResponse({ error: "Invalid JSON body" }, { status: 400 });
  }

  const text = String(payload?.text || "").trim();
  const voiceId = payload?.voice_id ? String(payload.voice_id) : "21m00Tcm4TlvDq8ikWAM";

  if (!text) return jsonResponse({ error: "Missing 'text' in request body" }, { status: 400 });
  if (text.length > 300) return jsonResponse({ error: "Input too long. Max 300 characters." }, { status: 400 });

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 30000);

  try {
    /*
    // Pass output_format as query param; ElevenLabs returns raw MP3 binary bytes
    const url = `https://api.elevenlabs.io/v1/text-to-speech/${encodeURIComponent(voiceId)}?output_format=mp3_44100_128`;
    const upstreamResponse = await fetch(url, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "xi-api-key": env.ELEVENLABS_API_KEY,
      },
      body: JSON.stringify({
        text,
        model_id: "eleven_multilingual_v2",
      }),
      signal: controller.signal,
    });

    clearTimeout(timeout);

    if (!upstreamResponse.ok) {
      const details = await upstreamResponse.text().catch(() => "");
      return jsonResponse(
        { error: `ElevenLabs HTTP ${upstreamResponse.status}`, details: details.slice(0, 500) },
        { status: 502 }
      );
    }

    const audioBuffer = await upstreamResponse.arrayBuffer();
    const audio_base64 = arrayBufferToBase64(audioBuffer);

    return jsonResponse({
      audio_base64,
      mime_type: "audio/mpeg",
    });
    */
    // ElevenLabs API disabled — returning stub response for development
    return jsonResponse({
      audio_base64: "",
      mime_type: "audio/mpeg",
    });
  } catch (err) {
    clearTimeout(timeout);
    return jsonResponse(
      { error: err.name === "AbortError" ? "ElevenLabs timed out." : err.message },
      { status: 504 }
    );
  }
}