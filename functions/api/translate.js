// Cloudflare Pages Function: /api/translate
function corsHeaders() {
  return {
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type, Authorization",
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

const GEMINI_MODELS = [
  "gemini-4-hydrogen",
  "gemini-3.8-flash",
  "gemini-3.5-flash-lite",
];

const YUE_TO_NAN_PROMPT = `You are an expert translator converting Cantonese (zh-HK) and Mandarin into natural, spoken Xiamen Hokkien (厦门闽南语) written strictly in Simplified Chinese characters (简体汉字) for a Minnan TTS engine.
1. Use authentic Xiamen colloquial vocabulary and particles (e.g., 朝早→早起, 晏昼→日昼, 而家→这满, 乜嘢→啥物, 冇→无, 唔係→毋是, 返屋企→转厝, 喺→伫, 佢→伊, 我哋→阮/咱, 畀→予, 知→知影, 饮水→啉水, 讲嘢→讲话).
2. Drop literal "係咪" and use natural Hokkien final particles ("……无？", "……未？", "……是无？").
3. Output ONLY Simplified Chinese characters and basic punctuation (，。？！). No Traditional characters, romanization, or explanations.`;

const NAN_TO_YUE_PROMPT = `You are an expert translator converting spoken Hokkien / Minnan (闽南语) transcriptions into natural, idiomatic Hong Kong Cantonese (廣東話口語) written in Traditional Chinese characters (繁體中文).
1. Convert Minnan vocabulary and grammar into everyday Hong Kong Cantonese (e.g., 啥物→乜嘢, 佗位→邊度, 遮→呢度, 遐→嗰度, 这满/這馬→而家, 无/無→冇, 毋是→唔係, 毋通→唔好, 毋免→唔使, 转厝/轉去厝裡→返屋企, 伫→喺, 伊→佢, 阮→我哋, 恁→你哋, 知影→知, 啉→飲, 食早顿→食早餐, 腹肚枵→肚餓, 无爽快→唔舒服, 忝→攰, 歇睏→抖下/休息下, 足寒→好凍, 多谢/劳力→唔該/多謝).
2. Output ONLY natural spoken Hong Kong Cantonese in Traditional Chinese characters and basic punctuation (，。？！). No Mandarin phrasing, romanization, brackets, or explanations.`;

function ruleFallback(text, direction) {
  if (!text) return "";
  if (direction === "nan_to_yue") {
    return text
      .replace(/啥物/g, "乜嘢")
      .replace(/佗位/g, "邊度")
      .replace(/這馬|这满/g, "而家")
      .replace(/毋是/g, "唔係")
      .replace(/毋通/g, "唔好")
      .replace(/毋免/g, "唔使")
      .replace(/知影/g, "知")
      .replace(/啉/g, "飲")
      .replace(/伊/g, "佢")
      .replace(/阮/g, "我哋")
      .replace(/恁/g, "你哋");
  }
  return text
    .replace(/唔該/g, "劳驾")
    .replace(/飲/g, "啉")
    .replace(/冇/g, "无")
    .replace(/邊度/g, "佗位")
    .replace(/你哋/g, "恁")
    .replace(/我哋/g, "阮")
    .replace(/佢/g, "伊");
}

async function callGeminiModel(text, systemPrompt, apiKey, modelName) {
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 20000);

  try {
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${modelName}:generateContent?key=${apiKey}`;
    const response = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        contents: [{ parts: [{ text }] }],
        systemInstruction: { parts: [{ text: systemPrompt }] },
        generationConfig: {
          maxOutputTokens: 256,
          thinkingConfig: { thinkingLevel: "LOW" },
        },
      }),
      signal: controller.signal,
    });

    if (!response.ok) {
      const errorText = await response.text();
      console.error(`Gemini ${modelName} HTTP ${response.status}:`, errorText);
      // Do not burn quota on 400 Bad Request
      return { text: null, retryable: response.status === 429 || response.status >= 500 };
    }

    const data = await response.json();
    const resultText = data?.candidates?.[0]?.content?.parts?.[0]?.text?.trim() || null;
    return { text: resultText, retryable: !resultText };
  } catch (err) {
    console.error("Gemini translation error for", modelName, err);
    return { text: null, retryable: true };
  } finally {
    clearTimeout(timeoutId);
  }
}

async function translateWithGemini(text, direction, apiKey) {
  if (!apiKey) return null;
  const systemPrompt = direction === "nan_to_yue" ? NAN_TO_YUE_PROMPT : YUE_TO_NAN_PROMPT;

  for (const modelName of GEMINI_MODELS) {
    const { text: result, retryable } = await callGeminiModel(text, systemPrompt, apiKey, modelName);
    if (result) return result;
    if (!retryable) break;
  }
  return null;
}

export async function onRequest(context) {
  const { request, env } = context;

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

  const text = String(payload?.text || "").trim();
  const direction = payload?.direction === "nan_to_yue" ? "nan_to_yue" : "yue_to_nan";

  if (!text) return jsonResponse({ error: "Missing 'text' in request body" }, { status: 400 });
  if (text.length > 150) return jsonResponse({ error: "Input too long. Max 150 characters." }, { status: 400 });

  let translated = await translateWithGemini(text, direction, env?.GEMINI_API_KEY);
  if (!translated) {
    translated = ruleFallback(text, direction);
  }

  return jsonResponse({
    input: text,
    direction,
    translated_text: translated,
    hokkien: direction === "yue_to_nan" ? translated : undefined,
    cantonese: direction === "nan_to_yue" ? translated : undefined,
  });
}