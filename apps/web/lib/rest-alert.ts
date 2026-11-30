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
