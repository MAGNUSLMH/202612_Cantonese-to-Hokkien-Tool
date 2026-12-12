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

const NIM_MODELS = [
  "z-ai/glm-5-3-flash",        // Note the hyphen in 5-3
  "moonshotai/kimi-k3",        // Full hosted API identifier
  "moonshotai/kimi-k3.1-pro",  // Note the dot in k3.1
];

const YUE_TO_NAN_PROMPT = `You are an expert translator converting Cantonese (zh-HK) and Mandarin into natural, spoken Xiamen Hokkien (厦门闽南语) written strictly in Simplified Chinese characters (简体汉字) for a Minnan TTS engine.
1. Use authentic Xiamen colloquial vocabulary (e.g., 朝早→早起, 晏昼→日昼, 而家→这满, 乜嘢/咩→啥物, 啱啱→拄才/刚才, 冇→无, 唔係→毋是, 返屋企→转厝, 喺→伫, 佢→伊, 我哋→阮/咱, 畀→予, 知→知影, 饮水→啉水, 讲嘢→讲话).
2. Preserve speaker emotion and Cantonese sentence-final exclamations/particles instead of deleting them:
   - Convert rhetorical/emphatic "咪啊 / 咪係囉 / 係咪呀" into natural Hokkien equivalents like "着无？", "就是按呢嘛！", or "毋是按呢？".
   - Convert question/tone particles ("咩呀 / 呀 / 啊 / 喎 / 啦 / 囉") into natural Xiamen final particles ("……呢？", "……无？", "……未？", "……啦！", "……喔！").
3. Output ONLY Simplified Chinese characters and basic punctuation (，。？！). No Traditional characters, romanization, thinking tags, or explanations.`;

const NAN_TO_YUE_PROMPT = `You are an expert translator converting spoken Hokkien / Minnan (闽南语) transcriptions into natural, idiomatic Hong Kong Cantonese (廣東話口語) written in Traditional Chinese characters (繁體中文).
1. Convert Minnan vocabulary and grammar into everyday Hong Kong Cantonese (e.g., 啥物→乜嘢, 佗位→邊度, 遮→呢度, 遐→嗰度, 这满/這馬→而家, 拄才→啱啱, 无/無→冇, 毋是→唔係, 毋通→唔好, 毋免→唔使, 转厝/轉去厝裡→返屋企, 伫→喺, 伊→佢, 阮→我哋, 恁→你哋, 知影→知, 啉→飲, 食早顿→食早餐, 腹肚枵→肚餓, 无爽快→唔舒服, 忝→攰, 歇睏→抖下/休息下, 足寒→好凍, 多谢/劳力→唔該/多謝).
2. Preserve emotional tone and final particles using natural Cantonese endings (呀, 啦, 喎, 囉, 咪啊, 咩).
3. Output ONLY natural spoken Hong Kong Cantonese in Traditional Chinese characters and basic punctuation (，。？！). No Mandarin phrasing, romanization, brackets, or explanations.`;

function ruleFallback(text, direction) {
  if (!text) return "";
  if (direction === "nan_to_yue") {
    return text
      .replace(/啥物/g, "乜嘢")
      .replace(/佗位/g, "邊度")
      .replace(/這馬|这满/g, "而家")
      .replace(/拄才/g, "啱啱")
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
    .replace(/啱啱/g, "拄才")
    .replace(/乜嘢|咩/g, "啥物")
    .replace(/唔該/g, "劳驾")
    .replace(/飲/g, "啉")
    .replace(/冇/g, "无")
    .replace(/邊度/g, "佗位")
    .replace(/你哋/g, "恁")
    .replace(/我哋/g, "阮")
    .replace(/佢/g, "伊")
    .replace(/咪啊/g, "着无")
    .replace(/呀|啊/g, "呢");
}

async function callNimModel(text, systemPrompt, apiKey, modelName) {
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 10000);

  try {
    const response = await fetch("https://integrate.api.nvidia.com/v1/chat/completions", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Authorization": `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        model: modelName,
        messages: [
          { role: "system", content: systemPrompt },
          { role: "user", content: text },
        ],
        temperature: 0.2,
        max_tokens: 256,
        // Disable chain-of-thought reasoning if supported so latency stays <1.5s
        chat_template_kwargs: { enable_thinking: false },
      }),
      signal: controller.signal,
    });

    if (!response.ok) {
      console.error(`NIM ${modelName} HTTP ${response.status}: translation failed`);
      return { text: null, retryable: response.status === 429 || response.status >= 500 };
    }

    const data = await response.json();
    let resultText = data?.choices?.[0]?.message?.content?.trim() || null;
    // Strip <think>...</think> blocks if a reasoning model emits them anyway
    if (resultText) {
      resultText = resultText.replace(/<think>[\s\S]*?<\/think>/gi, "").trim();
    }
    return { text: resultText || null, retryable: !resultText };
  } catch (err) {
    console.error(`NIM ${modelName} request failed: ${err.name}`);
    return { text: null, retryable: true };
  } finally {
    clearTimeout(timeoutId);
  }
}

async function translateWithNim(text, direction, apiKey) {
  if (!apiKey) return null;
  const systemPrompt = direction === "nan_to_yue" ? NAN_TO_YUE_PROMPT : YUE_TO_NAN_PROMPT;

  // Bound total upstream wait time to roughly 20 seconds (2 × 10-second timeout).
  for (const modelName of NIM_MODELS.slice(0, 2)) {
    const { text: result, retryable } = await callNimModel(text, systemPrompt, apiKey, modelName);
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

  let translated = await translateWithNim(text, direction, env?.NVIDIA_API_KEY);
  const usedFallback = !translated;
  if (!translated) {
    translated = ruleFallback(text, direction);
  }

  return jsonResponse({
    input: text,
    direction,
    translated_text: translated,
    fallback: usedFallback,
    hokkien: direction === "yue_to_nan" ? translated : undefined,
    cantonese: direction === "nan_to_yue" ? translated : undefined,
  });
}