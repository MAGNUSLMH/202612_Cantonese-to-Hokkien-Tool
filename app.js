// app.js - frontend logic for Cantonese → Fujian Hokkien TTS

const statusTextEl = document.getElementById("statusText");
const statusDetailEl = document.getElementById("statusDetail");
const recordButton = document.getElementById("recordButton");
const cantoneseInput = document.getElementById("cantoneseInput");
const translateSpeakButton = document.getElementById("translateSpeakButton");
const hokkienSection = document.getElementById("hokkienSection");
const hokkienTextEl = document.getElementById("hokkienText");
const audioPlayer = document.getElementById("audioPlayer");
const replayButton = document.getElementById("replayButton");
const errorBanner = document.getElementById("errorBanner");
const infoBanner = document.getElementById("infoBanner");
const recordHint = document.getElementById("recordHint");

let recognition = null;
let isRecording = false;
let audioUnlocked = false;

function hasWebSpeechSupport() {
  return "webkitSpeechRecognition" in window || "SpeechRecognition" in window;
}

function updateStatus(mode, detail) {
  const modeClassMap = {
    idle: "status-idle",
    listening: "status-listening",
    translating: "status-translating",
    synthesizing: "status-synthesizing",
    playing: "status-playing",
  };

  // Reset classes
  statusTextEl.className = "status-pill";

  const cls = modeClassMap[mode] || modeClassMap.idle;
  statusTextEl.classList.add(cls);

  const labelMap = {
    idle: "Idle",
    listening: "Listening…",
    translating: "Translating…",
    synthesizing: "Waking GPU / Generating Audio…",
    playing: "Playing Hokkien Audio",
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

function initRecognition() {
  if (!hasWebSpeechSupport()) {
    recordHint.textContent =
      "Browser speech recognition for zh-HK is not available here. Please type Cantonese manually.";
    recordButton.disabled = true;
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
    recordButton.textContent = "Stop Recording";
    updateStatus("listening", "Listening for Cantonese (zh-HK)…");
    clearError();
  };

  recognition.onerror = (event) => {
    isRecording = false;
    recordButton.textContent = "Start Recording";
    updateStatus("idle", "Speech recognition error.");
    showError(
      `Speech recognition error: ${event.error}. You can still type Cantonese manually.`
    );
  };

  recognition.onend = () => {
    isRecording = false;
    recordButton.textContent = "Start Recording";
    updateStatus("idle", "Stopped listening.");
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

  unlockAudio();

  try {
    recognition.start();
  } catch (err) {
    showError("Could not start speech recognition. Please try again or type manually.");
  }
}

function stopRecording() {
  if (recognition && isRecording) {
    recognition.stop();
  }
}

async function translateAndSpeak() {
  clearError();
  clearInfo();

  const cantoneseText = cantoneseInput.value.trim();
  if (!cantoneseText) {
    showError("Please record or type some Cantonese text first.");
    return;
  }

  if (cantoneseText.length > 150) {
    showError("Please shorten the text to 150 characters or less before synthesis.");
    return;
  }

  unlockAudio();

  updateStatus("translating", "Sending text to /api/translate…");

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
    showError(
      `Translation failed: ${err.message}. The backend /api/translate must be deployed before this step works.`
    );
    updateStatus("idle", "Translation failed.");
    return;
  }

  updateStatus("synthesizing", "Requesting Hokkien audio from /api/tts…");

  let coldStartTimer = null;
  coldStartTimer = setTimeout(() => {
    showInfo("Waking speech engine… This may take a few seconds on cold start.");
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

    updateStatus("playing", "Playing synthesized Hokkien audio.");

    try {
      await audioPlayer.play();
    } catch (err) {
      showInfo(
        "Audio is ready. Tap the play button in the audio controls to listen."
      );
    }

    replayButton.disabled = false;
  } catch (err) {
    showError(
      `TTS synthesis failed: ${err.message}. The backend /api/tts must be deployed before audio playback works.`
    );
    updateStatus("idle", "TTS failed.");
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
        "This browser does not support zh-HK speech recognition. Please type Cantonese manually."
      );
      return;
    }

    if (isRecording) {
      stopRecording();
    } else {
      startRecording();
    }
  });

  translateSpeakButton.addEventListener("click", () => {
    translateAndSpeak();
  });

  replayButton.addEventListener("click", async () => {
    clearError();
    clearInfo();
    if (!audioPlayer.src) {
      showError("No Hokkien audio available yet.");
      return;
    }

    updateStatus("playing", "Replaying synthesized Hokkien audio.");
    try {
      await audioPlayer.play();
    } catch (err) {
      showInfo("Tap play in the audio controls to listen.");
    }
  });

  audioPlayer.addEventListener("ended", () => {
    updateStatus("idle", "Playback finished.");
  });
}

function bootstrap() {
  updateStatus("idle", "Ready to listen.");
  if (!hasWebSpeechSupport()) {
    recordHint.textContent =
      "Browser speech recognition for zh-HK is not available. Type Cantonese manually and use the Translate & Speak button.";
  }
  setupEventListeners();
}

bootstrap();
