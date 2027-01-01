/**
 * Props passed to both the iOS Live Activity (Lock Screen + Dynamic Island) and Android Live
 * Ongoing Notification during an active workout (PRD §9.1).
 *
 * Privacy invariant (PRD §20.3): never includes readiness, soreness, pain flags, notes, or
 * nutrition data.
 */
export interface WorkoutLiveProps {
  /** Workout day title (e.g. "Upper Body Push"). */
  workoutTitle: string;
  /** Current or next exercise name. */
  exerciseName: string;
  /** Current set summary (e.g. "Set 3 of 4" or "All sets done"). */
  setLabel: string;
  /** Overall session progress in completed exercises (e.g. "2 / 10 exercises"). */
  progressLabel: string;
  /** Compact exercise progress label for Dynamic Island / small chips (e.g. "2/10"). */
  compactProgress: string;
  /** 0..1 completion fraction for progress bars. */
  progress: number;
  /** Status label ("Resting", "Active rest", or "In progress"). */
  statusLabel: string;
  /** Formatted remaining rest time (e.g. "1:15"), or empty string when not resting. */
  restLabel: string;
  /** Epoch ms when the current rest started, or null when not resting. */
  restStartedAtMs: number | null;
  /** Epoch ms when the current rest ends, or null when not resting. */
  restEndsAtMs: number | null;
}

export interface WorkoutLiveState {
  props: WorkoutLiveProps;
  /** Localized Android notification channel name (e.g. "Active workout"). */
  channelName: string;
  /** Localized non-resting status label (e.g. "In progress") for native post-rest transition. */
  idleStatusLabel: string;
  /** Deep link opened when the user taps the Lock Screen / Dynamic Island / notification card. */
  deepLinkUrl: string;
  /** Accessible fallback title for Android screen readers / non-custom notification views. */
  fallbackTitle: string;
  /** Accessible fallback body for Android screen readers / non-custom notification views. */
  fallbackText: string;
}
