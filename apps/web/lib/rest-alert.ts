// The alert when rest ends (PRD §9.1, #6 spike). On iPhone nothing can fire while the screen is
// locked, so live mode keeps the screen on and alerts in the app: a visible state, a short sound
// once a tap has unlocked audio, and vibration where the platform has it (Android).

let audio: AudioContext | null = null;

/** Call from a tap (completing a set), so the browser lets the alert sound play later. */
export function unlockAudio(): void {
  try {
    audio ??= new AudioContext();
    if (audio.state === "suspended") void audio.resume();
  } catch {
    // No Web Audio: the alert is visual (and vibration where available).
  }
}

/** Two short tones and a buzz. Silent where the platform doesn't allow it. */
export function restOverAlert(): void {
  try {
    navigator.vibrate?.([200, 100, 200]);
  } catch {
    // Not allowed: the visual state still shows.
  }
  if (!audio || audio.state !== "running") return;
  const start = audio.currentTime;
  for (const offset of [0, 0.25]) {
    const tone = audio.createOscillator();
    const gain = audio.createGain();
    tone.frequency.value = 880;
    gain.gain.setValueAtTime(0.0001, start + offset);
    gain.gain.exponentialRampToValueAtTime(0.3, start + offset + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + offset + 0.18);
    tone.connect(gain).connect(audio.destination);
    tone.start(start + offset);
    tone.stop(start + offset + 0.2);
  }
}

/**
 * One short beep for a timed set's countdown: a low tick for 3-2-1, a higher one for "go".
 * Silent until a tap has unlocked audio; "go" also buzzes where vibration exists.
 */
export function countdownBeep(kind: "tick" | "go"): void {
  if (kind === "go") {
    try {
      navigator.vibrate?.(150);
    } catch {
      // Not allowed: the visual count still shows.
    }
  }
  if (!audio || audio.state !== "running") return;
  const start = audio.currentTime;
  const length = kind === "go" ? 0.32 : 0.12;
  const tone = audio.createOscillator();
  const gain = audio.createGain();
  tone.frequency.value = kind === "go" ? 1175 : 660;
  gain.gain.setValueAtTime(0.0001, start);
  gain.gain.exponentialRampToValueAtTime(0.25, start + 0.02);
  gain.gain.exponentialRampToValueAtTime(0.0001, start + length);
  tone.connect(gain).connect(audio.destination);
  tone.start(start);
  tone.stop(start + length + 0.02);
}
