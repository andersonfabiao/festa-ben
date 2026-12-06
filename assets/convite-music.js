(() => {
  "use strict";

  const audio = document.querySelector("#rsvpThemeAudio");
  const player = document.querySelector("#rsvpMusic");
  const button = document.querySelector("#rsvpMusicButton");
  const label = document.querySelector("#rsvpMusicLabel");
  const stateKey = "ben-invite-audio";
  // Mesmo nível-base usado no convite animado para a troca de página ser contínua.
  const themeVolume = 0.08;
  const arrivedFromInvite = new URLSearchParams(location.search).get("music") === "1";
  let state = null;
  let blocked = false;
  let explicitlyPaused = false;
  let attempting = false;
  let wasPlayingBeforeHidden = false;
  let audioCtx = null;
  let themeGain = null;

  try {
    state = JSON.parse(sessionStorage.getItem(stateKey) || "null");
  } catch {
    state = null;
  }

  const freshState = state && Number.isFinite(state.savedAt) && Date.now() - state.savedAt < 30 * 60 * 1000;
  const savedShouldPlay = freshState ? state.shouldPlay !== false : true;
  explicitlyPaused = freshState && savedShouldPlay === false && !arrivedFromInvite;

  audio.loop = true;
  // Detecta navegadores (como Safari no iPhone) em que audio.volume é somente leitura (1.0).
  // Nesses casos, o volume precisa passar por Web Audio GainNode para ficar igual ao do convite.
  audio.volume = themeVolume;
  const nativeVolumeIgnored = Math.abs(audio.volume - themeVolume) > 0.02;
  player.hidden = true;

  const applyThemeGain = () => {
    if (themeGain && audioCtx) {
      themeGain.gain.value = themeVolume;
      audio.volume = 1;
    } else {
      audio.volume = themeVolume;
    }
  };

  const ensureAudioMixer = ({ fromGesture = false } = {}) => {
    const AudioContextClass = window.AudioContext || window.webkitAudioContext;
    if (!AudioContextClass) return false;
    try {
      if (!audioCtx) {
        const candidate = new AudioContextClass();
        if (candidate.state === "suspended") {
          if (fromGesture) {
            candidate.resume().catch(() => {});
          } else {
            candidate.close?.().catch(() => {});
            return false;
          }
        }
        audioCtx = candidate;
        const source = audioCtx.createMediaElementSource(audio);
        themeGain = audioCtx.createGain();
        themeGain.gain.value = themeVolume;
        audio.volume = 1;
        source.connect(themeGain);
        themeGain.connect(audioCtx.destination);
      }
      if (audioCtx.state === "suspended" && fromGesture) {
        audioCtx.resume().catch(() => {});
      }
      applyThemeGain();
      return !!(audioCtx && themeGain && audioCtx.state === "running");
    } catch {
      return false;
    }
  };

  const saveState = () => {
    try {
      sessionStorage.setItem(stateKey, JSON.stringify({
        currentTime: Number.isFinite(audio.currentTime) ? audio.currentTime : 0,
        shouldPlay: !audio.paused && !explicitlyPaused,
        volume: themeVolume,
        savedAt: Date.now(),
      }));
    } catch {
      // O controle continua funcionando sem armazenamento.
    }
  };

  const updateControl = (mode) => {
    const playing = !audio.paused;
    player.hidden = mode === "hidden";
    player.classList.toggle("needs-tap", mode === "blocked");
    button.setAttribute("aria-pressed", String(!playing));
    button.setAttribute("aria-label", playing ? "Pausar música" : "Continuar música");
    label.textContent = playing
      ? "Música tocando"
      : mode === "blocked"
        ? "Continuar música"
        : "Música pausada";
  };

  const continueAudio = async ({ fromGesture = false } = {}) => {
    if (attempting) return;
    attempting = true;
    try {
      const mixerRunning = ensureAudioMixer({ fromGesture });
      // No iPhone/iPad (onde audio.volume é ignorado), só toca quando o GainNode
      // estiver pronto para garantir exatamente o mesmo volume baixo do convite.
      if (nativeVolumeIgnored && !mixerRunning && !fromGesture) {
        blocked = true;
        updateControl("blocked");
        return;
      }
      if (audioCtx && audioCtx.state === "suspended" && fromGesture) {
        await audioCtx.resume().catch(() => {});
      }
      applyThemeGain();
      await audio.play();
      blocked = false;
      updateControl("hidden");
    } catch {
      blocked = true;
      updateControl("blocked");
    } finally {
      attempting = false;
    }
  };

  const applySavedTime = () => {
    if (!Number.isFinite(audio.duration) || audio.duration <= 0) return;
    const savedTime = freshState && Number.isFinite(state.currentTime) ? state.currentTime : 0;
    const travelTime = freshState && savedShouldPlay
      ? Math.max(0, (Date.now() - state.savedAt) / 1000)
      : 0;
    const target = savedTime + travelTime;
    audio.currentTime = Math.min(target, Math.max(0, audio.duration - .25));
  };

  if (audio.readyState >= 1) applySavedTime();
  else audio.addEventListener("loadedmetadata", applySavedTime, { once: true });

  if (!explicitlyPaused || arrivedFromInvite) {
    // Tenta retomar sozinho. Se o navegador bloquear, o botão discreto aparece
    // e qualquer toque na página também tenta iniciar a música.
    continueAudio({ fromGesture: false });
  } else {
    updateControl("paused");
  }

  audio.addEventListener("canplay", () => {
    if (!explicitlyPaused && audio.paused) continueAudio({ fromGesture: false });
  }, { once: true });

  const detachResumeListeners = () => {
    document.removeEventListener("pointerdown", resumeOnGesture);
    document.removeEventListener("click", resumeOnGesture);
    document.removeEventListener("keydown", resumeOnGesture);
  };

  const resumeOnGesture = () => {
    if (explicitlyPaused) {
      detachResumeListeners();
      return;
    }
    ensureAudioMixer({ fromGesture: true });
    if (audio.paused) {
      continueAudio({ fromGesture: true }).then(() => {
        if (!audio.paused && (!audioCtx || audioCtx.state === "running")) detachResumeListeners();
      });
    } else if (!audioCtx || audioCtx.state === "running") {
      detachResumeListeners();
    }
  };
  document.addEventListener("pointerdown", resumeOnGesture, { passive: true });
  document.addEventListener("click", resumeOnGesture);
  document.addEventListener("keydown", resumeOnGesture);

  button.addEventListener("click", async () => {
    if (audio.paused) {
      explicitlyPaused = false;
      await continueAudio({ fromGesture: true });
    } else {
      explicitlyPaused = true;
      audio.pause();
      updateControl("paused");
    }
    saveState();
  });

  audio.addEventListener("pause", () => {
    if (audio.ended) return;
    updateControl(blocked ? "blocked" : "paused");
  });

  audio.addEventListener("ended", () => {
    if (!explicitlyPaused) {
      audio.currentTime = 0;
      continueAudio({ fromGesture: false });
    }
    saveState();
  });

  document.addEventListener("visibilitychange", () => {
    if (document.hidden) {
      wasPlayingBeforeHidden = !audio.paused && !explicitlyPaused;
      audio.pause();
      return;
    }
    if (wasPlayingBeforeHidden && !explicitlyPaused) continueAudio({ fromGesture: false });
    wasPlayingBeforeHidden = false;
  });

  window.addEventListener("pagehide", saveState);
})();
