// Cloudflare Pages Function: /api/translate
// Translates Cantonese (zh-HK) text into Xiamen Hokkien (厦门闽南语).
// Uses Gemini AI when GEMINI_API_KEY is available, with a fallback to a
// simple rule-based Cantonese→Hokkien mapper.

function corsHeaders() {
  return {
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type, Authorization",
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

// ---------------------------------------------------------------------------
// Rule-based Cantonese → (approximate) Hokkien mapping fallback
// ---------------------------------------------------------------------------

function cantoneseToHokkien(text) {
  if (!text) return "";

  let result = text;

  const replacements = [
    // Common courtesy / thanks
    { pattern: /唔該/g, replacement: "勞駕" },

    // Eat / drink
    { pattern: /飲/g, replacement: "啉" },
    { pattern: /食/g, replacement: "食" }, // keep as is (spoken too)

    // Negation / have-not
    { pattern: /冇/g, replacement: "無" },

    // Clothing / items
    { pattern: /件衫/g, replacement: "領衫" },

    // Location / where
    { pattern: /邊度/g, replacement: "佗位" },

    // Pronouns (very rough, context-free)
    { pattern: /你哋/g, replacement: "恁" },
    { pattern: /我哋/g, replacement: "阮" },
    { pattern: /你/g, replacement: "汝" },

    // Some time / aspect particles can be softened or dropped; here we just keep them.
  ];

  for (const rule of replacements) {
    result = result.replace(rule.pattern, rule.replacement);
  }

  return result;
}

// Export for reuse by other modules
export { cantoneseToHokkien }

// ---------------------------------------------------------------------------
// Gemini AI translation (Cantonese / Mandarin → Xiamen Hokkien)
// ---------------------------------------------------------------------------

const GEMINI_MODELS = [
  "gemini-3.8-flash",
  "gemini-3-flash-preview",
  "gemini-3.5-flash-lite",
];

const SYSTEM_PROMPT = `You are an expert translator specializing in converting Cantonese and Standard Chinese (Mandarin) into natural,spoken Xiamen Hokkien (厦门闽南语) written strictly in Simplified Chinese characters (简体汉字) for a Minnan text-to-speech engine.

Strict Output Rules

1. Xiamen Dialect Only: Use authentic Xiamen (Amoy) colloquial vocabulary and grammar.
2. No Cantonese or Mandarin Leakage: Replace all Cantonese and Mandarin function words with Minnan equivalents:
   - 早上 / 朝早 → 早起 (or 透早)
   - 晚上 / 夜晚 → 暗暝
   - 现在 / 而家 → 这满 (or 这阵)
   - 什么 / 乜嘢 → 啥物
   - 没有 / 冇 → 无
   - 不是 / 唔係 → 毋是
   - 回家 / 返屋企 → 转厝
   - 在 / 喺 → 伫
   - 他 / 佢 → 伊
   - 我们 / 我哋 → 阮 (exclusive) or 咱 (inclusive)
   - 给 / 畀 → 予
   - 知道 / 知 → 知影
   - 吃饭 / 食饭 → 食饭
   - 喝水 / 饮水 → 啉水
   - 说话 / 讲嘢 → 讲话
3. TTS-Safe Simplified Characters Only: Output ONLY Simplified Chinese characters and basic punctuation (，。？！). Never output Traditional characters, romanization, pinyin, tone numbers, brackets, or explanations.

Examples

Input: 朝早起身记得饮水，唔好成日唔食早餐。
Output: 早起爬起来会记得啉水，毋通规工无食早起顿。

Input: 佢而家喺边度？叫佢快啲返屋企啦。
Output: 伊这满伫佗位？叫伊紧转厝啦。

Input: 你昨天晚上去哪里了？我找了你很久。
Output: 你昨暝去佗位？我揣你真久矣。

Input: 这件事情我真的不知道该怎么跟他说。
Output: 这层代志我真正毋知影欲按怎共伊讲.`;

async function callGeminiModel(text, apiKey, modelName) {
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 3000); // 3s timeout per model

  try {
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${modelName}:generateContent?key=${apiKey}`;

    const body = {
      contents: [{ parts: [{ text }] }],
      systemInstruction: { parts: [{ text: SYSTEM_PROMPT }] },
      generationConfig: {
        maxOutputTokens: 256,
        thinkingConfig: { thinkingLevel: "minimal" },
      },
    };

    const response = await fetch(url, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify(body),
      signal: controller.signal,
    });

    if (!response.ok) {
      throw new Error(`Gemini ${modelName} HTTP ${response.status}`);
    }

    const data = await response.json();

    if (!data || !Array.isArray(data.candidates) || data.candidates.length === 0) {
      throw new Error(`Gemini ${modelName} returned no candidates`);
    }

    const candidate = data.candidates[0];
    const parts = candidate && candidate.content && candidate.content.parts;

    if (!Array.isArray(parts) || parts.length === 0 || typeof parts[0].text !== "string") {
      throw new Error(`Gemini ${modelName} candidate has no text part`);
    }

    const resultText = parts[0].text.trim();
    if (!resultText) {
      throw new Error(`Gemini ${modelName} returned empty text`);
    }

    return resultText;
  } catch (err) {
    // In Cloudflare workers we can log errors; translation will fall back if all models fail.
    console.error("Gemini translation error for", modelName, err);
    return null;
  } finally {
    clearTimeout(timeoutId);
  }
}

async function translateWithGemini(text, apiKey) {
  if (!apiKey) return null;

  for (const modelName of GEMINI_MODELS) {
    const result = await callGeminiModel(text, apiKey, modelName);
    if (result) {
      return result;
    }
  }

  return null;
}

// ---------------------------------------------------------------------------
// Cloudflare entrypoint
// ---------------------------------------------------------------------------

export async function onRequest(context) {
  const { request, env } = context;

  if (request.method === "OPTIONS") {
    return handleOptions();
  }

  if (request.method !== "POST") {
    return jsonResponse({ error: "Method not allowed" }, { status: 405 });
  }

  let payload;
  try {
    payload = await request.json();
  } catch (err) {
    return jsonResponse({ error: "Invalid JSON body" }, { status: 400 });
  }

  const rawText = (payload && payload.text) || "";
  const text = String(rawText).trim();

  if (!text) {
    return jsonResponse({ error: "Missing 'text' in request body" }, { status: 400 });
  }

  if (text.length > 150) {
    return jsonResponse(
      { error: "Input too long. Max 150 characters." },
      { status: 400 }
    );
  }

  const apiKey = env && env.GEMINI_API_KEY;

  let hokkien;
  try {
    hokkien = await translateWithGemini(text, apiKey);
  } catch (err) {
    console.error("Gemini translation pipeline failed", err);
    hokkien = null;
  }

  if (!hokkien) {
    hokkien = cantoneseToHokkien(text);
  }

  return jsonResponse({ input: text, hokkien });
}
