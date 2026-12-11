// app.js - frontend logic for restructured 廣東話 → 閩南話 TTS (2 pages)

const statusTextEl = document.getElementById("statusText");
const statusDetailEl = document.getElementById("statusDetail");
const recordButton = document.getElementById("recordButton");
const stopButton = document.getElementById("stopButton");
const cantoneseInput = document.getElementById("cantoneseInput");
const translateSpeakButton = document.getElementById("translateSpeakButton");
const hokkienSection = document.getElementById("hokkienSection");
const hokkienTextEl = document.getElementById("hokkienText");
const audioPlayer = document.getElementById("audioPlayer");
//const audioPlayer2 = document.getElementById("audioPlayer2");
const replayButton = document.getElementById("replayButton");
//const replayButton2 = document.getElementById("replayButton2");
const errorBanner = document.getElementById("errorBanner");
const infoBanner = document.getElementById("infoBanner");
const appHeader = document.getElementById("appHeader");

const pagesContainer = document.getElementById("pagesContainer");
const pageSections = Array.from(document.querySelectorAll(".page"));
const prevPageButton = document.getElementById("prevPageButton");
const nextPageButton = document.getElementById("nextPageButton");
const pageIndicatorText = document.getElementById("pageIndicatorText");

const loadingOverlay = document.getElementById("loadingOverlay");
const loadingPhaseText = document.getElementById("loadingPhaseText");

const volumeSlider = document.getElementById("volumeSlider");
const volumeLabelButtons = Array.from(document.querySelectorAll(".volume-label"));
const volumeSlider2 = document.getElementById("volumeSlider2");
const volumeLabelButtons2 = Array.from(
  document.querySelectorAll(".volume-control[data-page='2'] .volume-label")
);

// Voice selection modal elements
const voiceModal = document.getElementById("voiceModal");
const voiceModalTitle = document.getElementById("modalTitle");
const voiceModalDescription = document.getElementById("modalDescription");
const voiceOptions = document.querySelectorAll(".voice-option");
const voiceModalClose = document.querySelector(".voice-modal-close");

const ELEVENLABS_VOICES = {
  male: "pNInz6obpgDQGcFmaJgB",   // Adam (Premade)
  female: "21m00Tcm4TlvDq8ikWAM", // Rachel (Premade)
};
const DEFAULT_ELEVENLABS_VOICE = ELEVENLABS_VOICES.female;

let recognition = null;
let isRecording = false;
let audioUnlocked = false;

let mediaRecorder = null;
let audioChunks = [];
let isRecordingMinnan = false;

let currentPageIndex = 0;
const TOTAL_PAGES = 2; // Fixed: only 2 pages

const VOLUME_LEVELS = [0.4, 0.5, 0.75, 0.9]; // Volume levels: 軟、正常、大聲、響亮

// Voice gender for Cantonese TTS: "male" or "female"
let voiceGender = "female";

// Latest Cantonese text stored for replay
let latestCantoneseText = "";

// Header color transition state
const headerColorState = {
  // Page 1 (Cantonese → Hokkien): sky blue
  // Page 2 (Hokkien → Cantonese): violet
  page1Color: "#38bdf8", // sky blue
  page2Color: "#CBC1FF", // violet rgb(204,163,255)
  currentColor: "#38bdf8",
  isTransitioning: false,
};

// Initialize header color based on current page
function updateHeaderColor() {
  const targetColor =
    currentPageIndex === 0
      ? headerColorState.page1Color
      : headerColorState.page2Color;

  if (headerColorState.currentColor !== targetColor) {
    headerColorState.currentColor = targetColor;
    appHeader.style.backgroundColor = targetColor;
    // Update text color for contrast
    const isViolet = currentPageIndex === 1;
    appHeader.style.color = "#0b1120";
  }
}

// Update header text based on current page (Cantonese→Hokkien or Hokkien→Cantonese)
function updateHeaderText() {
  const isPage2 = currentPageIndex === 1;

  // Toggle visibility of title elements
  const cantoneseTitle = document.querySelector(".cantonese-title");
  const hokkienTitle = document.querySelector(".hokkien-title");

  if (cantoneseTitle && hokkienTitle) {
    if (isPage2) {
      cantoneseTitle.hidden = true;
      hokkienTitle.hidden = false;
    } else {
      cantoneseTitle.hidden = false;
      hokkienTitle.hidden = true;
    }
  }

  // Toggle subtitle visibility
  const cantoneseSubtitle = document.querySelector(".cantonese-subtitle");
  const hokkienSubtitle = document.querySelector(".hokkien-subtitle");

  if (cantoneseSubtitle && hokkienSubtitle) {
    if (isPage2) {
      cantoneseSubtitle.hidden = true;
      hokkienSubtitle.hidden = false;
    } else {
      cantoneseSubtitle.hidden = false;
      hokkienSubtitle.hidden = true;
    }
  }
}

// Update header text when page changes
updateHeaderText();

// Header color transition during page swipe
let swipeStartX = 0;
let swipeCurrentX = 0;
let swipeStartColor = "";
let swipeStartTime = 0;

function initSwipeColorTransition() {
  // Track swipe start
  pagesContainer.addEventListener("touchstart", (e) => {
    swipeStartX = e.changedTouches[0].clientX;
    swipeStartTime = Date.now();
    swipeStartColor = getComputedStyle(appHeader).backgroundColor;
  });

  pagesContainer.addEventListener("touchmove", (e) => {
    swipeCurrentX = e.changedTouches[0].clientX;
  });

  pagesContainer.addEventListener("touchend", (e) => {
    const swipeDistance = swipeCurrentX - swipeStartX;
    const swipeTime = Date.now() - swipeStartTime;

    // Only process if swipe happened quickly enough
    if (swipeTime < 500) {
      const pageWidth = pagesContainer.clientWidth;
      const swipeRatio = swipeDistance / pageWidth;

      // If swiped significantly right (more than 30% of page width)
      if (swipeRatio > 0.3 && currentPageIndex > 0) {
        // Swipe to previous page
        goToPage(currentPageIndex - 1);
      } else if (swipeRatio < -0.3 && currentPageIndex < TOTAL_PAGES - 1) {
        // Swipe to next page
        goToPage(currentPageIndex + 1);
      }
    }

    // Reset swipe tracking
    swipeStartX = 0;
    swipeCurrentX = 0;
  });
}

// Fix the double-swipe issue: prevent going to page 1 when swiping right on page 2
function fixSwipeIssue() {
  pagesContainer.addEventListener("touchend", (e) => {
    const swipeDistance = e.changedTouches[0].clientX - swipeStartX;

    // If on page 2 (index 1) and swiping right, prevent going to page 1
    // unless it's a very small movement (like a tap)
    if (currentPageIndex === 1 && swipeDistance > 20) {
      // Prevent default and go back to current page
      e.preventDefault();
      // Stay on current page
      pagesContainer.scrollLeft = (currentPageIndex * pagesContainer.clientWidth) || 0;
      updatePageNav();
      return;
    }

    // Normal swipe handling
    const pageWidth = pagesContainer.clientWidth;
    const swipeRatio = swipeDistance / pageWidth;

    if (swipeRatio > 0.3 && currentPageIndex > 0) {
      goToPage(currentPageIndex - 1);
    } else if (swipeRatio < -0.3 && currentPageIndex < TOTAL_PAGES - 1) {
      goToPage(currentPageIndex + 1);
    }
  });
}

// Multi-page horizontal navigation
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
  updateHeaderColor(); // Update header color when page changes
  updateHeaderText(); // Update header text based on page mode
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

  // Initialize swipe gestures
  initSwipeColorTransition();
  fixSwipeIssue();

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
      updateHeaderColor(); // Update header color on scroll too
      updateHeaderText();
      scrollAnimationHandle = null;
    });
  });
}

// Volume control for Page 1 (Modal TTS, controllable)
function applyVolumeFromIndex(index, options = {}, pageNum = 1) {
  const clampedIndex = Math.max(0, Math.min(VOLUME_LEVELS.length - 1, index));
  const volume = VOLUME_LEVELS[clampedIndex];

  // Apply to the correct audio player based on page
  //const selectedAudioPlayer = pageNum === 1 ? audioPlayer : audioPlayer2;
  const selectedAudioPlayer = audioPlayer;
  selectedAudioPlayer.volume = volume;

  // Highlight labels for the correct volume control
  const labelBtns = pageNum === 1 ? volumeLabelButtons : volumeLabelButtons2;
  labelBtns.forEach((btn) => {
    const level = Number(btn.dataset.level || "0");
    if (level === clampedIndex) {
      btn.classList.add("active");
    } else {
      btn.classList.remove("active");
    }
  });

  // Keep slider and ARIA value in sync
  const slider = pageNum === 1 ? volumeSlider : volumeSlider2;
  if (slider) {
    slider.value = String(clampedIndex);
    slider.setAttribute("aria-valuenow", String(clampedIndex));
  }

  // Persist to localStorage
  try {
    window.localStorage.setItem("hokkien_tts_volume_level", String(clampedIndex));
  } catch {
    // Ignore storage errors
  }
}

function setupVolume() {
  let initialIndex = 1; // default: 正常 → 0.5
  try {
    const stored = window.localStorage.getItem("hokkien_tts_volume_level");
    if (stored != null) {
      const parsed = Number(stored);
      if (!Number.isNaN(parsed)) {
        initialIndex = Math.max(0, Math.min(VOLUME_LEVELS.length - 1, parsed));
      }
    }
  } catch {
    // localStorage may be unavailable; keep default
  }

  // Apply to both pages' audio players
  applyVolumeFromIndex(initialIndex, { skipPersist: true }, 1);
  applyVolumeFromIndex(initialIndex, { skipPersist: true }, 2);

  // Page 1 volume slider
  if (volumeSlider) {
    volumeSlider.addEventListener("input", (event) => {
      const index = Number(event.target.value);
      applyVolumeFromIndex(index, { skipPersist: true }, 1);
    });
  }

  // Page 1 volume label buttons
  volumeLabelButtons.forEach((btn) => {
    btn.addEventListener("click", () => {
      const level = Number(btn.dataset.level || "0");
      applyVolumeFromIndex(level, { skipPersist: true }, 1);
    });
  });

  // Page 2 volume slider
  if (volumeSlider2) {
    volumeSlider2.addEventListener("input", (event) => {
      const index = Number(event.target.value);
      applyVolumeFromIndex(index, { skipPersist: true }, 2);
    });
  }

  // Page 2 volume label buttons
  volumeLabelButtons2.forEach((btn) => {
    btn.addEventListener("click", () => {
      const level = Number(btn.dataset.level || "0");
      applyVolumeFromIndex(level, { skipPersist: true }, 2);
    });
  });
}

// Speech recognition setup
function hasWebSpeechSupport() {
  return "webkitSpeechRecognition" in window || "SpeechRecognition" in window;
}

function updateStatus(mode, detail) {
  const modeClassMap = {
    idle: "status-idle",
    listening: "status-listening",
    recognizing: "status-translating",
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
    recognizing: "辨識中 Recognizing…",
    translating: "翻譯中 Translating…",
    synthesizing: "合成中 Synthesizing…",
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

// Loading overlay functions
function showLoadingOverlay(mode) {
  if (!loadingOverlay) return;
  loadingOverlay.hidden = false;
  // Set phase text based on mode
  if (loadingPhaseText) {
    const phaseMap = {
      translate: "Gemini 翻譯",
      tts: "Modal 語言模型啟動中...",
      asr: "Modal ASR",
    };
    loadingPhaseText.textContent = phaseMap[mode] || mode;
    // Add mode class for color styling
    loadingPhaseText.className = `loading-phase-${mode}`;
  }
}

function hideLoadingOverlay() {
  if (loadingOverlay) {
    loadingOverlay.hidden = true;
  }
}

function setLoadingPhaseText(text) {
  if (loadingPhaseText) {
    loadingPhaseText.textContent = text;
  }
}

/*
 * Cantonese speech recognition (Web Speech API, zh-HK, ON PRESS interaction)
 */
function initRecognition() {
  if (!hasWebSpeechSupport()) {
    const recordHint = document.getElementById("recordHint");
    if (recordHint) {
      recordHint.textContent =
        "瀏覽器未支援 zh-HK 語音辨識。請直接輸入廣東話文字。Browser speech recognition is not available.";
    }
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

  if (typeof unlockAudio === "function") {
    unlockAudio();
  }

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

/*
 * Translation + TTS flow (Cantonese → Hokkien → Modal TTS)
 * Page 1: Cantonese input + translate + TTS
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

  if (typeof unlockAudio === "function") {
    unlockAudio();
  }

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

    // Apply current volume preference
    try {
      const stored = window.localStorage.getItem("hokkien_tts_volume_level");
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
    hideLoadingOverlay();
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

/*
 * Hokkien recording (Modal ASR via /api/asr) - Page 2
 */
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

      let suffix; // Declare suffix at function scope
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
    const minnanRecordBtn = document.getElementById("recordMinnanButton");
    const minnanStopBtn = document.getElementById("stopMinnanButton");
    if (minnanRecordBtn) {
      minnanRecordBtn.classList.add("recording");
      minnanRecordBtn.disabled = true;
    }
    if (minnanStopBtn) minnanStopBtn.disabled = false;
    updateStatus("listening", "聽緊阿婆講閩南話 Listening to Minnan…");
  } catch (err) {
    showError(`無法開啟麥克風 Microphone error: ${err.message}`);
  }
}

function stopMinnanRecording() {
  if (mediaRecorder && isRecordingMinnan) {
    mediaRecorder.stop();
    isRecordingMinnan = false;
    const minnanRecordBtn = document.getElementById("recordMinnanButton");
    const minnanStopBtn = document.getElementById("stopMinnanButton");
    if (minnanRecordBtn) {
      minnanRecordBtn.classList.remove("recording");
      minnanRecordBtn.disabled = false;
    }
    if (minnanStopBtn) minnanStopBtn.disabled = true;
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

    // Display ASR Hokkien transcript in #minnanMandarinText and ensure its parent container is unhidden
    const minnanMandarinTextEl = document.getElementById("minnanMandarinText");
    if (minnanMandarinTextEl) {
      minnanMandarinTextEl.textContent = mandarinText;
      minnanMandarinTextEl.hidden = false;
      const parentContainer = minnanMandarinTextEl.closest(".minnan-card") || minnanMandarinTextEl.parentElement;
      if (parentContainer) {
        parentContainer.hidden = false;
      }
    }

    // Call translateAndSynthesizeCantonese(mandarinText) BEFORE calling hideLoadingOverlay()
    await translateAndSynthesizeCantonese(mandarinText);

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

/*
 * Translate Hokkien text to Cantonese and synthesize via browser TTS
 */
async function translateAndSynthesizeCantonese(mandarinText) {
  if (!mandarinText) {
    updateStatus("idle", "無文本可翻譯 No text to translate.");
    return;
  }

  updateStatus("translating", "翻譯中 translating Hokkien → Cantonese…");

  try {
    const translateRes = await fetch("/api/translate", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ text: mandarinText, direction: "nan_to_yue" }),
    });

    if (!translateRes.ok) {
      throw new Error(`Translate endpoint returned ${translateRes.status}`);
    }

    const translateData = await translateRes.json();
    const cantoneseText = translateData.cantonese || translateData.translated_text || "";

    if (!cantoneseText) {
      throw new Error("Translate endpoint did not return Cantonese text.");
    }

    // Display Cantonese translation text on Page 2
    const cantoneseDisplayEl = document.getElementById("page2CantoneseText") || document.getElementById("minnanCantoneseText");
    if (cantoneseDisplayEl) {
      cantoneseDisplayEl.textContent = cantoneseText;
      cantoneseDisplayEl.hidden = false;
    }

    updateStatus("synthesizing", "合成中 synthesizing Cantonese translation via browser TTS…");

    // Use browser-based Cantonese TTS with voice gender selection
    const synthesized = await speakCantoneseBrowser(cantoneseText, voiceGender);

    if (synthesized) {
      updateStatus("playing", "播緊廣東話語音 Playing synthesized Cantonese audio.");
    } else {
      showInfo("瀏覽器合成失敗 Browser synthesis failed.");
      updateStatus("idle", "瀏覽器合成失敗 Browser synthesis failed.");
    }
  } catch (err) {
    console.error("Translate + browser TTS pipeline error:", err);
    showError(`翻譯或合成過程出錯: ${err.message}`);
    updateStatus("idle", "翻譯或合成過程錯誤 Pipeline error.");
  }
}

/*
 * ElevenLabs TTS synthesis - Page 2, routed through Cloudflare Function
 * Disabled: comment-out the upstream API block; re-enable when ElevenLabs plan upgrades.
 */
 /* async function synthesizeElevenLabs(text, voiceId) {
  const voice = voiceId || DEFAULT_ELEVENLABS_VOICE;

  try {
    const res = await fetch("/api/elevenlabs", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        text: text,
        voice_id: voice,
        model_id: "eleven_multilingual_v2",
        output_format: "audio_44100_128_stereo",
      }),
    });

    if (!res.ok) {
      throw new Error(`ElevenLabs API returned ${res.status}`);
    }

    const data = await res.json();

    if (!data.audio_base64) {
      throw new Error("Missing audio_base64 in ElevenLabs response.");
    }

    // Decode data.audio_base64 as an MP3 Blob (type: "audio/mpeg")
    const binary = atob(data.audio_base64);
    const len = binary.length;
    const bytes = new Uint8Array(len);
    for (let i = 0; i < len; i++) {
      bytes[i] = binary.charCodeAt(i);
    }
    const blob = new Blob([bytes], { type: "audio/mpeg" });
    const url = URL.createObjectURL(blob);

    audioPlayer2.src = url;
    audioPlayer2.load();
    audioPlayer2.volume = 0.7;
    updateStatus("playing", "播緊廣東話語音 Playing ElevenLabs synthesized audio.");

    try {
      await audioPlayer2.play();
    } catch (err) {
      showInfo("音訊已準備好。若未自動播放，請按播放器中的播放按鈕。");
    }

    replayButton2.disabled = false;
    return true;
  } catch (err) {
    console.error("ElevenLabs synthesis error:", err);
    return false;
  }
} */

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
 * Cantonese TTS via browser Web Speech API
 * Supports male/female voice selection from available zh-HK voices.
 */
function speakCantoneseBrowser(text, gender = "female") {
  if (!("speechSynthesis" in window)) {
    updateStatus("idle", "此瀏覽器不支援語音合成 Browser speech synthesis not available.");
    return Promise.resolve(false);
  }

  return new Promise((resolve) => {
    const speakNow = (voices) => {
      window.speechSynthesis.cancel();

      const cantoVoices = voices.filter((v) =>
        v.lang.toLowerCase().replace("_", "-").includes("zh-hk")
      );

      const maleVoice = cantoVoices.find((v) =>
        /wanlung|danny|male|man|男/i.test(v.name)
      );
      const femaleVoice = cantoVoices.find((v) =>
        /hiu|sin-?ji|tracy|female|woman|女/i.test(v.name)
      );

      const utterance = new SpeechSynthesisUtterance(text);
      utterance.lang = "zh-HK";
      utterance.volume = 0.7;
      utterance.rate = 1.0;

      if (gender === "male") {
        utterance.voice = maleVoice || cantoVoices[0] || voices[0] || null;
        utterance.pitch = maleVoice ? 0.95 : 0.85;
      } else {
        utterance.voice = femaleVoice || cantoVoices[0] || voices[0] || null;
        utterance.pitch = femaleVoice ? 1.05 : 1.1;
      }

      // Store latest text and enable Page 2 replay button
      latestCantoneseText = text;
      if (typeof replayButton2 !== "undefined" && replayButton2) {
        replayButton2.disabled = false;
      }

      utterance.onend = () => {
        updateStatus("idle", "播放完成 Cantonese speech finished.");
      };

      utterance.onerror = () => {
        updateStatus("idle", "語音合成出錯 Speech synthesis error.");
      };

      window.speechSynthesis.speak(utterance);
      updateStatus("playing", "播緊廣東話語音 Playing Cantonese audio.");
      resolve(true);
    };

    const voices = window.speechSynthesis.getVoices();
    if (voices.length > 0) {
      speakNow(voices);
    } else {
      window.speechSynthesis.onvoiceschanged = () => {
        window.speechSynthesis.onvoiceschanged = null;
        speakNow(window.speechSynthesis.getVoices());
      };
    }
  });
}

/*
 * Setup event listeners
 */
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

  /*replayButton2.addEventListener("click", async () => {
    clearError();
    clearInfo();

    // If we have stored Cantonese text, replay via browser TTS;
    // otherwise fall back to checking the audio element src
    if (latestCantoneseText) {
      updateStatus("playing", "再播廣東話語音 Replaying synthesized Cantonese audio.");
      try {
        speakCantoneseBrowser(latestCantoneseText, voiceGender);
      } catch (err) {
        showInfo("若未自動播放，請再按一下重播按鈕。");
      }
      return;
    }

    if (!audioPlayer2.src) {
      showError("暫時沒有廣東話音訊。No Cantonese audio is available yet.");
      return;
    }

    updateStatus("playing", "再播廣東話語音 Replaying synthesized Cantonese audio.");
    try {
      await audioPlayer2.play();
    } catch (err) {
      showInfo("若未自動播放，請按播放器中的播放按鈕。Press play in the audio controls.");
    }
  });*/

  audioPlayer.addEventListener("ended", () => {
    updateStatus("idle", "播放完畢 Playback finished.");
  });

  // Hokkien recording on Page 2
  if (document.getElementById("recordMinnanButton")) {
    document.getElementById("recordMinnanButton").addEventListener("click", () => {
      startMinnanRecording();
    });
  }

  if (document.getElementById("stopMinnanButton")) {
    document.getElementById("stopMinnanButton").addEventListener("click", () => {
      stopMinnanRecording();
    });
  }
}

/*
 * Voice selection modal — let user choose male/female Cantonese TTS voice
 */
function setupVoiceSelection() {
  const selector = document.getElementById("voiceGenderSelector");

  // If selector already exists in HTML, just wire up event listeners
  if (selector) {
    const maleRadio = selector.querySelector('input[value="male"]');
    const femaleRadio = selector.querySelector('input[value="female"]');

    // Re-wire event listeners if they exist
    if (maleRadio) {
      maleRadio.addEventListener("change", () => {
        voiceGender = "male";
        // Re-synthesize if we have text
        if (latestCantoneseText) {
          speakCantoneseBrowser(latestCantoneseText, voiceGender);
        }
      });
    }
    if (femaleRadio) {
      femaleRadio.addEventListener("change", () => {
        voiceGender = "female";
        if (latestCantoneseText) {
          speakCantoneseBrowser(latestCantoneseText, voiceGender);
        }
      });
    }
    return;
  }

  // Create voice gender selector
  const newSelector = document.createElement("div");
  newSelector.id = "voiceGenderSelector";
  newSelector.className = "voice-gender-selector";
  newSelector.innerHTML = `
    <span class="voice-gender-label">聲音性別 Voice:</span>
    <label class="voice-option male-option" title="Male male voice">
      <input type="radio" name="voiceGender" value="male" ${voiceGender === "male" ? "checked" : ""} />
      <span>男聲 Male</span>
    </label>
    <label class="voice-option female-option" title="Female female voice">
      <input type="radio" name="voiceGender" value="female" ${voiceGender === "female" ? "checked" : ""} />
      <span>女聲 Female</span>
    </label>
  `;

  // Insert after the page indicator in the nav
  const pageIndicator = document.querySelector(".page-nav-status");
  if (pageIndicator) {
    pageIndicator.parentNode.insertBefore(newSelector, pageIndicator.nextSibling);
  } else {
    const nav = document.querySelector(".page-nav");
    if (nav) {
      nav.insertBefore(newSelector, nav.firstChild);
    }
  }

  // Wire up radio buttons
  const voiceSelector = document.getElementById("voiceGenderSelector");
  const maleRadio = voiceSelector.querySelector('input[value="male"]');
  const femaleRadio = voiceSelector.querySelector('input[value="female"]');

  maleRadio.addEventListener("change", () => {
    voiceGender = "male";
    // Re-synthesize if we have text
    if (latestCantoneseText) {
      speakCantoneseBrowser(latestCantoneseText, voiceGender);
    }
  });

  femaleRadio.addEventListener("change", () => {
    voiceGender = "female";
    if (latestCantoneseText) {
      speakCantoneseBrowser(latestCantoneseText, voiceGender);
    }
  });
}

// Bootstrap
function bootstrap() {
  updateStatus("idle", "準備聽你講廣東話 Ready to listen.");

  // Initial button states for recording
  if (!hasWebSpeechSupport()) {
    const recordHint = document.getElementById("recordHint");
    if (recordHint) {
      recordHint.textContent =
        "瀏覽器未支援 zh-HK 語音辨識。請直接輸入廣東話文字。Browser speech recognition is not available.";
    }
    recordButton.disabled = true;
    stopButton.disabled = true;
  } else {
    recordButton.disabled = false;
    stopButton.disabled = true;
  }

  // Setup voice selection
  setupVoiceSelection();

  setupPageNavigation();
  setupVolume();
  setupEventListeners();

  // Start at status page (Page 1) without animation
  goToPage(0, { behavior: "auto" });
}

bootstrap();