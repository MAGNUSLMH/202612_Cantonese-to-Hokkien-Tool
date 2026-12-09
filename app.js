// app.js - frontend logic for 廣東話 → 閩南話 TTS



const statusTextEl = document.getElementById("statusText");
const statusDetailEl = document.getElementById("statusDetail");
const recordButton = document.getElementById("recordButton");
const stopButton = document.getElementById("stopButton");
const cantoneseInput = document.getElementById("cantoneseInput");
const translateSpeakButton = document.getElementById("translateSpeakButton");
const hokkienSection = document.getElementById("hokkienSection");
const hokkienTextEl = document.getElementById("hokkienText");
const audioPlayer = document.getElementById("audioPlayer");
const replayButton = document.getElementById("replayButton");
const errorBanner = document.getElementById("errorBanner");
const infoBanner = document.getElementById("infoBanner");
const recordHint = document.getElementById("recordHint");

const pagesContainer = document.getElementById("pagesContainer");
const pageSections = Array.from(document.querySelectorAll(".page"));
const prevPageButton = document.getElementById("prevPageButton");
const nextPageButton = document.getElementById("nextPageButton");
const pageIndicatorText = document.getElementById("pageIndicatorText");

const loadingOverlay = document.getElementById("loadingOverlay");
const loadingPhaseText = document.getElementById("loadingPhaseText");

const volumeSlider = document.getElementById("volumeSlider");
const volumeLabelButtons = Array.from(document.querySelectorAll(".volume-label"));

let recognition = null;
let isRecording = false;
let audioUnlocked = false;

const recordMinnanButton = document.getElementById("recordMinnanButton");
const stopMinnanButton = document.getElementById("stopMinnanButton");
const minnanMandarinTextEl = document.getElementById("minnanMandarinText");

let mediaRecorder = null;
let audioChunks = [];
let isRecordingMinnan = false;

let currentPageIndex = 0;
const TOTAL_PAGES = pageSections.length;

const VOLUME_LEVELS = [0.4, 0.5, 0.75, 0.9];
const VOLUME_STORAGE_KEY = "hokkien_tts_volume_level";

function hasWebSpeechSupport() {
  return "webkitSpeechRecognition" in window || "SpeechRecognition" in window;
}

function updateStatus(mode, detail) {
  const modeClassMap = {
    idle: "status-idle",
    listening: "status-listening",
    recognizing: "status-translating", // reuses existing pill styling
    translating: "status-translating",
    synthesizing: "status-synthesizing",
    playing: "status-playing",
  };

  statusTextEl.className = "status-pill";
  const cls = modeClassMap[mode] || modeClassMap.idle;
  statusTextEl.classList.add(cls);

  const labelMap = {
    idle: "閒置 Idle",
    listening: "聽緊 Listening…",
    recognizing: "辨識閩南話中 Recognizing Minnan…",
    translating: "翻譯中 Translating…",
    synthesizing: "合成語音中 Synthesizing…",
    playing: "播放中 Playing…",
  };

  statusTextEl.textContent = labelMap[mode] || labelMap.idle;
  statusDetailEl.textContent = detail || "";
}

function showError(message) {
  errorBanner.textContent = message;
  errorBanner.hidden = false;
}

function clearError() {
  errorBanner.hidden = true;
  errorBanner.textContent = "";
}

function showInfo(message) {
  infoBanner.textContent = message;
  infoBanner.hidden = false;
}

function clearInfo() {
  infoBanner.hidden = true;
  infoBanner.textContent = "";
}

function unlockAudio() {
  if (audioUnlocked) return;
  try {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) {
      audioUnlocked = true;
      return;
    }
    const ctx = new AudioCtx();
    const buffer = ctx.createBuffer(1, 1, 22050);
    const source = ctx.createBufferSource();
    source.buffer = buffer;
    source.connect(ctx.destination);
    source.start(0);
    if (ctx.state === "suspended") {
      ctx.resume();
    }
    audioUnlocked = true;
  } catch (err) {
    audioUnlocked = true;
  }
}

/*
 * Multi-page horizontal navigation
 */
function goToPage(targetIndex, options = {}) {
  const clampedIndex = Math.max(0, Math.min(TOTAL_PAGES - 1, targetIndex));
  currentPageIndex = clampedIndex;

  const pageEl = pageSections[clampedIndex];
  if (pageEl) {
    pageEl.scrollIntoView({
      behavior: options.behavior || "smooth",
      block: "nearest",
      inline: "center",
    });
  }

  updatePageNav();
}

function updatePageNav() {
  if (!pageIndicatorText) return;
  prevPageButton.disabled = currentPageIndex === 0;
  nextPageButton.disabled = currentPageIndex === TOTAL_PAGES - 1;
  pageIndicatorText.textContent = `${currentPageIndex + 1} / ${TOTAL_PAGES}`;
}

function setupPageNavigation() {
  updatePageNav();

  prevPageButton.addEventListener("click", () => {
    goToPage(currentPageIndex - 1);
  });

  nextPageButton.addEventListener("click", () => {
    goToPage(currentPageIndex + 1);
  });

  // Keep nav state in sync when user swipes horizontally
  let scrollAnimationHandle = null;
  pagesContainer.addEventListener("scroll", () => {
    if (scrollAnimationHandle != null) return;
    scrollAnimationHandle = window.requestAnimationFrame(() => {
      const scrollLeft = pagesContainer.scrollLeft;
      const width = pagesContainer.clientWidth || 1;
      const index = Math.round(scrollLeft / width);
      currentPageIndex = Math.max(0, Math.min(TOTAL_PAGES - 1, index));
      updatePageNav();
      scrollAnimationHandle = null;
    });
  });
}

/*
 * Loading overlay (Gemini translate phase + Modal TTS phase)
 */
function setLoadingPhaseText(phase) {
  if (!loadingPhaseText) return;

  if (phase === "asr") {
    loadingPhaseText.textContent = "正在辨識閩南話...";
  } else if (phase === "translate") {
    loadingPhaseText.textContent = "Gemini 努力翻譯中...";
  } else if (phase === "tts") {
    loadingPhaseText.textContent = "Modal 模型啓動中...";
  } else {
    loadingPhaseText.textContent = "";
  }
}

function showLoadingOverlay(phase) {
  loadingOverlay.hidden = false;
  loadingOverlay.classList.remove("loading-success");
  setLoadingPhaseText(phase);
}

function hideLoadingOverlay() {
  loadingOverlay.hidden = true;
  loadingOverlay.classList.remove("loading-success");
  setLoadingPhaseText(null);
}

function showLoadingSuccessAndNavigate() {
  loadingOverlay.classList.add("loading-success");
  // Optional bilingual completion text
  loadingPhaseText.textContent = "完成啦 Done";

  setTimeout(() => {
    hideLoadingOverlay();
    // Automatically move to Hokkien text + audio page
    goToPage(TOTAL_PAGES - 1);
  }, 500);
}

/*
 * Volume slider (session-persisted, capped at 0.9)
 */
function applyVolumeFromIndex(index, options = {}) {
  const clampedIndex = Math.max(0, Math.min(VOLUME_LEVELS.length - 1, index));
  const volume = VOLUME_LEVELS[clampedIndex];

  audioPlayer.volume = volume; // cap already applied via VOLUME_LEVELS

  // Highlight labels
  volumeLabelButtons.forEach((btn) => {
    const level = Number(btn.dataset.level || "0");
    if (level === clampedIndex) {
      btn.classList.add("active");
    } else {
      btn.classList.remove("active");
    }
  });

  // Keep slider and ARIA value in sync
  if (volumeSlider) {
    volumeSlider.value = String(clampedIndex);
    volumeSlider.setAttribute("aria-valuenow", String(clampedIndex));
  }

  if (!options.skipPersist) {
    try {
      window.localStorage.setItem(VOLUME_STORAGE_KEY, String(clampedIndex));
    } catch {
      // Ignore storage errors
    }
  }
}

function setupVolume() {
  let initialIndex = 1; // default: 正常 → 0.5
  try {
    const stored = window.localStorage.getItem(VOLUME_STORAGE_KEY);
    if (stored != null) {
      const parsed = Number(stored);
      if (!Number.isNaN(parsed)) {
        initialIndex = Math.max(0, Math.min(VOLUME_LEVELS.length - 1, parsed));
      }
    }
  } catch {
    // localStorage may be unavailable; keep default
  }

  applyVolumeFromIndex(initialIndex, { skipPersist: true });

  if (volumeSlider) {
    volumeSlider.addEventListener("input", (event) => {
      const index = Number(event.target.value);
      applyVolumeFromIndex(index);
    });
  }

  volumeLabelButtons.forEach((btn) => {
    btn.addEventListener("click", () => {
      const level = Number(btn.dataset.level || "0");
      applyVolumeFromIndex(level);
    });
  });
}

/*
 * Speech recognition setup
 */
function initRecognition() {
  if (!hasWebSpeechSupport()) {
    recordHint.textContent =
      "瀏覽器未支援 zh-HK 語音辨識。請直接輸入廣東話文字。Browser speech recognition is not available.";
    recordButton.disabled = true;
    stopButton.disabled = true;
    return;
  }

  const SpeechRecognition =
    window.SpeechRecognition || window.webkitSpeechRecognition;

  recognition = new SpeechRecognition();
  recognition.lang = "zh-HK";
  recognition.interimResults = true;
  recognition.continuous = false;

  recognition.onstart = () => {
    isRecording = true;
    updateStatus(
      "listening",
      "聽緊廣東話 Listening for Cantonese (zh-HK)…"
    );
    clearError();
    recordButton.disabled = true;
    stopButton.disabled = false;
  };

  recognition.onerror = (event) => {
    isRecording = false;
    updateStatus("idle", "語音辨識出錯 Speech recognition error.");
    recordButton.disabled = false;
    stopButton.disabled = true;
    showError(
      `語音辨識出錯 Speech recognition error: ${event.error}. 你仍然可以直接輸入廣東話文字。`
    );
  };

  recognition.onend = () => {
    isRecording = false;
    updateStatus("idle", "已停止聽講 Stopped listening.");
    recordButton.disabled = false;
    stopButton.disabled = true;
  };

  recognition.onresult = (event) => {
    let transcript = "";
    for (let i = event.resultIndex; i < event.results.length; i++) {
      transcript += event.results[i][0].transcript;
    }

    // Always display only the latest recognized sentence.
    // This is the text that will be sent to translation and TTS.
    cantoneseInput.value = transcript;
  };
}

function startRecording() {
  if (!recognition) {
    initRecognition();
    if (!recognition) return;
  }

  if (isRecording) {
    return;
  }

  unlockAudio();

  try {
    recognition.start();
  } catch (err) {
    showError(
      "無法開始語音辨識。請再試一次，或直接輸入文字。Could not start speech recognition."
    );
  }
}

function stopRecording() {
  if (recognition && isRecording) {
    recognition.stop();
  }
}

async function startMinnanRecording() {
  clearError();
  clearInfo();

  if (isRecordingMinnan) return;
  if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
    showError("此瀏覽器不支援麥克風錄音。Microphone recording is not supported.");
    return;
  }

  try {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    audioChunks = [];
    mediaRecorder = new MediaRecorder(stream);

    mediaRecorder.ondataavailable = (event) => {
      if (event.data.size > 0) {
        audioChunks.push(event.data);
      }
    };

    mediaRecorder.onstop = async () => {
      // Stop microphone tracks so the browser recording indicator turns off
      stream.getTracks().forEach((track) => track.stop());

      const mimeType = mediaRecorder.mimeType || "audio/webm";
      // Determine suffix: prefer .webm, fall back to .ogg, and handle Safari iOS audio/mp4
      if (mimeType.includes("ogg")) {
        suffix = ".ogg";
      } else if (mimeType.includes("mp4") || mimeType.includes("video")) {
        // Safari iOS may produce video/mp4; use .m4a suffix
        suffix = ".m4a";
      } else {
        suffix = ".webm";
      }
      const audioBlob = new Blob(audioChunks, { type: mimeType });

      await transcribeMinnanAudio(audioBlob, suffix);
    };

    mediaRecorder.start();
    isRecordingMinnan = true;
    if (recordMinnanButton) recordMinnanButton.disabled = true;
    if (stopMinnanButton) stopMinnanButton.disabled = false;
    updateStatus("listening", "聽緊阿婆講閩南話 Listening to Minnan…");
  } catch (err) {
    showError(`無法開啟麥克風 Microphone error: ${err.message}`);
  }
}

function stopMinnanRecording() {
  if (mediaRecorder && isRecordingMinnan) {
    mediaRecorder.stop();
    isRecordingMinnan = false;
    if (recordMinnanButton) recordMinnanButton.disabled = false;
    if (stopMinnanButton) stopMinnanButton.disabled = true;
  }
}

async function transcribeMinnanAudio(audioBlob, suffix = ".webm") {
  updateStatus("recognizing", "正在將閩南話轉為書面語… 正在呼叫 /api/asr。");
  showLoadingOverlay("asr");

  let coldStartTimer = setTimeout(() => {
    showInfo("正在喚醒閩南話辨識模型… 若為冷啟動，可能需幾秒。Waking ASR engine…");
  }, 4000);

  try {
    const audioBase64 = await blobToBase64(audioBlob);

    const res = await fetch("/api/asr", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        audio_base64: audioBase64,
        suffix: suffix,
      }),
    });

    if (!res.ok) {
      throw new Error(`ASR endpoint returned ${res.status}`);
    }

    const data = await res.json();
    const mandarinText = data.mandarin_text || "";

    if (!mandarinText) {
      throw new Error("未能辨識出內容 No speech detected.");
    }

    if (minnanMandarinTextEl) {
      minnanMandarinTextEl.textContent = mandarinText;
    }

    hideLoadingOverlay();
    updateStatus("idle", "辨識完成 Minnan transcription complete.");
  } catch (err) {
    hideLoadingOverlay();
    showError(`閩南話辨識失敗 ASR failed: ${err.message}`);
    updateStatus("idle", "辨識失敗 ASR failed.");
  } finally {
    clearTimeout(coldStartTimer);
  }
}

function blobToBase64(blob) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      // Strip "data:audio/webm;base64," prefix
      const base64 = reader.result.split(",")[1];
      resolve(base64);
    };
    reader.onerror = reject;
    reader.readAsDataURL(blob);
  });
}


/*
 * Translation + TTS flow with loading overlay
 */
async function translateAndSpeak() {
  clearError();
  clearInfo();

  const cantoneseText = cantoneseInput.value.trim();
  if (!cantoneseText) {
    showError("請先錄音或輸入一段廣東話文字。Please provide Cantonese text.");
    return;
  }

  if (cantoneseText.length > 150) {
    showError(
      "請把文字縮短至不多於 150 個字，再作合成。Please limit text to 150 characters."
    );
    return;
  }

  unlockAudio();

  updateStatus("translating", "Gemini 努力翻譯中… 正在呼叫 /api/translate。");
  showLoadingOverlay("translate");

  let hokkienText = "";

  try {
    const res = await fetch("/api/translate", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ text: cantoneseText }),
    });

    if (!res.ok) {
      throw new Error(`Translate endpoint returned ${res.status}`);
    }

    const data = await res.json();
    hokkienText = data.hokkien || data.text || "";

    if (!hokkienText) {
      throw new Error("Translate endpoint did not return Hokkien text.");
    }

    hokkienTextEl.textContent = hokkienText;
    hokkienSection.hidden = false;
  } catch (err) {
    hideLoadingOverlay();
    showError(
      `翻譯失敗 Translation failed: ${err.message}. 請確認 /api/translate 已在 Cloudflare Pages 部署。`
    );
    updateStatus("idle", "翻譯失敗 Translation failed.");
    return;
  }

  updateStatus("synthesizing", "Modal 模型啓動中… 正在呼叫 /api/tts。");
  setLoadingPhaseText("tts");

  let coldStartTimer = null;
  coldStartTimer = setTimeout(() => {
    showInfo(
      "正在喚醒語音引擎… 若為冷啟動，可能需幾秒。Waking speech engine…"
    );
  }, 4000);

  try {
    const res = await fetch("/api/tts", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ text: hokkienText }),
    });

    if (!res.ok) {
      throw new Error(`TTS endpoint returned ${res.status}`);
    }

    const data = await res.json();

    if (!data.audio_base64) {
      throw new Error("Missing audio_base64 in TTS response.");
    }

    const blob = base64ToWavBlob(data.audio_base64);
    const url = URL.createObjectURL(blob);

    audioPlayer.src = url;
    audioPlayer.load();

    // Apply current volume preference to new audio
    try {
      const stored = window.localStorage.getItem(VOLUME_STORAGE_KEY);
      if (stored != null) {
        const idx = Number(stored);
        if (!Number.isNaN(idx)) {
          audioPlayer.volume = VOLUME_LEVELS[Math.max(0, Math.min(VOLUME_LEVELS.length - 1, idx))];
        }
      }
    } catch {
      // ignore
    }

    updateStatus("playing", "播緊閩南話語音 Playing synthesized Hokkien audio.");

    try {
      await audioPlayer.play();
    } catch (err) {
      showInfo(
        "音訊已準備好。若未自動播放，請按播放器中的播放按鈕。Audio is ready; press play if needed."
      );
    }

    replayButton.disabled = false;
    showLoadingSuccessAndNavigate();
  } catch (err) {
    hideLoadingOverlay();
    showError(
      `TTS 合成失敗 Synthesis failed: ${err.message}. 請確認 /api/tts 已在 Cloudflare Pages 部署。`
    );
    updateStatus("idle", "TTS 合成失敗 TTS failed.");
  } finally {
    if (coldStartTimer) {
      clearTimeout(coldStartTimer);
    }
  }
}

function base64ToWavBlob(base64) {
  const binary = atob(base64);
  const len = binary.length;
  const bytes = new Uint8Array(len);
  for (let i = 0; i < len; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new Blob([bytes], { type: "audio/wav" });
}

function setupEventListeners() {
  recordButton.addEventListener("click", () => {
    clearError();
    clearInfo();

    if (!hasWebSpeechSupport()) {
      showError(
        "此瀏覽器不支援 zh-HK 語音辨識。請直接輸入廣東話文字。This browser does not support speech recognition."
      );
      return;
    }

    startRecording();
  });

  stopButton.addEventListener("click", () => {
    clearError();
    clearInfo();
    stopRecording();
  });

  translateSpeakButton.addEventListener("click", () => {
    translateAndSpeak();
  });

  replayButton.addEventListener("click", async () => {
    clearError();
    clearInfo();
    if (!audioPlayer.src) {
      showError("暫時沒有閩南話音訊。No Hokkien audio is available yet.");
      return;
    }

    updateStatus("playing", "再播閩南話語音 Replaying synthesized Hokkien audio.");
    try {
      await audioPlayer.play();
    } catch (err) {
      showInfo("若未自動播放，請按播放器中的播放按鈕。Press play in the audio controls.");
    }
  });

  audioPlayer.addEventListener("ended", () => {
    updateStatus("idle", "播放完畢 Playback finished.");
  });


  if (recordMinnanButton) {
    recordMinnanButton.addEventListener("click", () => {
      startMinnanRecording();
    });
  }

  if (stopMinnanButton) {
    stopMinnanButton.addEventListener("click", () => {
      stopMinnanRecording();
    });
  }
}

function bootstrap() {
  updateStatus("idle", "準備聽你講廣東話 Ready to listen.");

  // Initial button states for recording
  if (!hasWebSpeechSupport()) {
    recordHint.textContent =
      "瀏覽器未支援 zh-HK 語音辨識。請直接輸入廣東話文字。Browser speech recognition is not available.";
    recordButton.disabled = true;
    stopButton.disabled = true;
  } else {
    recordButton.disabled = false;
    stopButton.disabled = true;
  }

  setupPageNavigation();
  setupVolume();
  setupEventListeners();

  // Start at status page without animation
  goToPage(0, { behavior: "auto" });
}

bootstrap();
