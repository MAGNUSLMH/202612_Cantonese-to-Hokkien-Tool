// Cloudflare Pages Function: /api/asr (PLACEHOLDER / MOCK MODE)
// Skips Modal ASR upstream and returns Hokkien phrases directly in `mandarin_text`
// to match Qwen3-ASR-WSM-Min output, which app.js then sends to /api/translate (nan_to_yue).

const SAMPLE_HOKKIEN_PHRASES = [
  "我今仔日早起食糜，這馬感覺有淡薄仔寒。",
  "多謝恁逐工照顧我，我佇遮足歡喜。",
  "我欲啉一寡燒水，坐佇遮歇睏一下。",
  "我的跤頭趺有淡薄仔痠，今仔日無愛做傷激烈的運動。",
];

let sampleIndex = 0;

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

export async function onRequest(context) {
  const { request } = context;

  if (request.method === "OPTIONS") {
    return new Response(null, { status: 204, headers: corsHeaders() });
  }

  if (request.method !== "POST") {
    return jsonResponse({ error: "Method not allowed" }, { status: 405 });
  }

  let payload;
  try {
    payload = await request.json();
  } catch {
    return jsonResponse({ error: "Invalid JSON body" }, { status: 400 });
  }

  if (!payload || !payload.audio_base64) {
    return jsonResponse(
      { error: "Missing 'audio_base64' in request body" },
      { status: 400 }
    );
  }

  const hokkienText =
    SAMPLE_HOKKIEN_PHRASES[sampleIndex % SAMPLE_HOKKIEN_PHRASES.length];
  sampleIndex += 1;

  // Brief simulated latency so loading overlay transitions are visible
  await new Promise((resolve) => setTimeout(resolve, 400));

  return jsonResponse({
    mandarin_text: hokkienText,
    detected_language: "nan",
    placeholder: true,
  });
}