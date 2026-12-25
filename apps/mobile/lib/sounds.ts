import { type AudioPlayer, createAudioPlayer, setAudioModeAsync } from "expo-audio";
import { AppState, Vibration } from "react-native";
import go from "../assets/sounds/go.wav";
import over from "../assets/sounds/over.wav";
import tick from "../assets/sounds/tick.wav";

// The timers' short sounds, the same tones as on the web. Playing one never stops the music someone
// trains to, and an iPhone on silent stays silent.

const SOURCES = { tick, go, over };
type Sound = keyof typeof SOURCES;

/** Made once and kept, so a beep is ready the moment it is due. */
let players: Record<Sound, AudioPlayer> | null = null;

/** Gets the sounds ready. Call when a timer starts, so its first beep isn't late. */
export function prepareSounds(): void {
  if (players) return;
  try {
    void setAudioModeAsync({ interruptionMode: "mixWithOthers", playsInSilentMode: false }).catch(
      () => undefined,
    );
    players = {
      tick: createAudioPlayer(SOURCES.tick),
      go: createAudioPlayer(SOURCES.go),
      over: createAudioPlayer(SOURCES.over),
    };
  } catch {
    // Without sound the timer on screen still works.
  }
}

/** Plays a sound while the app is on screen. "go" buzzes too. */
export function play(sound: Sound): void {
  if (AppState.currentState !== "active") return;
  if (sound === "go") Vibration.vibrate(150);
  prepareSounds();
  const player = players?.[sound];
  if (!player) return;
  void player
    .seekTo(0)
    .then(() => player.play())
    .catch(() => undefined);
}
