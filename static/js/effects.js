/* EMEffects — confetti crackers, floating balloons & synth sound FX.
   No audio/image files needed: sounds are generated with WebAudio,
   balloons/confetti are drawn with canvas-confetti + CSS. */
(function () {
  "use strict";

  const SOUND_KEY = "em_sound_on";
  let soundOn = localStorage.getItem(SOUND_KEY) !== "off";
  let audioCtx = null;

  function ctx() {
    if (!audioCtx) audioCtx = new (window.AudioContext || window.webkitAudioContext)();
    if (audioCtx.state === "suspended") audioCtx.resume();
    return audioCtx;
  }

  // Tiny synthesized tones — avoids shipping audio files.
  function tone(freq, dur, type, gainPeak, delay) {
    if (!soundOn) return;
    try {
      const c = ctx();
      const osc = c.createOscillator();
      const gain = c.createGain();
      osc.type = type || "sine";
      osc.frequency.value = freq;
      const t0 = c.currentTime + (delay || 0);
      gain.gain.setValueAtTime(0.0001, t0);
      gain.gain.exponentialRampToValueAtTime(gainPeak || 0.2, t0 + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
      osc.connect(gain).connect(c.destination);
      osc.start(t0);
      osc.stop(t0 + dur + 0.02);
    } catch (e) { /* audio not available — ignore silently */ }
  }

  const sounds = {
    add: () => tone(740, 0.12, "triangle", 0.15),
    remove: () => tone(300, 0.1, "sine", 0.1),
    success: () => { tone(523, 0.12, "sine", 0.18, 0); tone(659, 0.12, "sine", 0.18, 0.1); tone(784, 0.22, "sine", 0.2, 0.2); },
    pop: () => tone(180, 0.08, "square", 0.12),
    click: () => tone(880, 0.05, "sine", 0.08),
  };

  function playSound(name) {
    if (sounds[name]) sounds[name]();
  }

  function setSoundOn(on) {
    soundOn = on;
    localStorage.setItem(SOUND_KEY, on ? "on" : "off");
    const btn = document.getElementById("soundToggleBtn");
    if (btn) btn.innerHTML = `<i class="bi bi-volume-${on ? "up-fill" : "mute-fill"}"></i>`;
  }

  // Confetti "crackers" burst from a screen point.
  function crackers(x, y) {
    if (typeof confetti !== "function") return;
    confetti({
      particleCount: 40,
      spread: 65,
      startVelocity: 35,
      origin: { x: x / window.innerWidth, y: y / window.innerHeight },
      colors: ["#FF3D57", "#FFC542", "#4ADE80", "#38BDF8", "#A78BFA"],
      scalar: 0.9,
      ticks: 120,
    });
  }

  // Floating emoji balloons rising from a screen point (pure CSS/DOM).
  const BALLOON_EMOJI = ["🎈", "🎉", "✨"];
  function balloons(x, y, count) {
    for (let i = 0; i < (count || 5); i++) {
      const el = document.createElement("div");
      el.className = "em-balloon";
      el.textContent = BALLOON_EMOJI[Math.floor(Math.random() * BALLOON_EMOJI.length)];
      const drift = (Math.random() - 0.5) * 140;
      el.style.left = (x + (Math.random() - 0.5) * 40) + "px";
      el.style.top = y + "px";
      el.style.setProperty("--drift", drift + "px");
      el.style.fontSize = (18 + Math.random() * 14) + "px";
      el.style.animationDelay = (Math.random() * 0.15) + "s";
      document.body.appendChild(el);
      setTimeout(() => el.remove(), 1800);
    }
  }

  // Full-screen celebratory burst for big moments (checkout success).
  function celebrateBig() {
    if (typeof confetti === "function") {
      confetti({ particleCount: 120, spread: 100, origin: { y: 0.6 }, colors: ["#FF3D57", "#FFC542", "#4ADE80", "#38BDF8"] });
      setTimeout(() => confetti({ particleCount: 80, spread: 120, origin: { y: 0.5 }, angle: 60, colors: ["#A78BFA", "#FFC542"] }), 200);
      setTimeout(() => confetti({ particleCount: 80, spread: 120, origin: { y: 0.5 }, angle: 120, colors: ["#38BDF8", "#4ADE80"] }), 350);
    }
    balloons(window.innerWidth / 2, window.innerHeight * 0.7, 10);
    playSound("success");
  }

  function celebrate(x, y) {
    crackers(x, y);
    balloons(x, y, 4);
  }

  document.addEventListener("DOMContentLoaded", () => {
    setSoundOn(soundOn);
    const btn = document.getElementById("soundToggleBtn");
    if (btn) btn.addEventListener("click", () => { setSoundOn(!soundOn); if (!soundOn) return; playSound("click"); });
  });

  window.EMEffects = { celebrate, celebrateBig, playSound, crackers, balloons };
})();
