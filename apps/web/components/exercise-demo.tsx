"use client";

import {
  EXERCISE_VIDEO_BUCKET,
  type ExerciseVideo,
  isLibraryClip,
  parseExerciseVideo,
} from "@formfuel/shared";
import { CirclePlay, X } from "lucide-react";
import { useReducedMotion } from "motion/react";
import { useTranslations } from "next-intl";
import { useEffect, useId, useRef, useState, useSyncExternalStore } from "react";
import { Button } from "@/components/ui/button";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { SUPABASE_URL } from "@/lib/supabase/env";
import { cn } from "@/lib/utils";

/** Where the seeded exercises' library clips live; empty when Supabase isn't configured. */
const LIBRARY_BASE_URL = SUPABASE_URL
  ? `${SUPABASE_URL}/storage/v1/object/public/${EXERCISE_VIDEO_BUCKET}`
  : "";

function subscribeOnline(onChange: () => void): () => void {
  window.addEventListener("online", onChange);
  window.addEventListener("offline", onChange);
  return () => {
    window.removeEventListener("online", onChange);
    window.removeEventListener("offline", onChange);
  };
}

/** Whether the browser reports a connection; assumed online while rendering on the server. */
function useOnline(): boolean {
  return useSyncExternalStore(
    subscribeOnline,
    () => navigator.onLine,
    () => true,
  );
}

/** One demo in its 16:9 frame: a host's embedded player, or a video file that loops. */
function DemoPlayer({ video, title }: { video: ExerciseVideo; title: string }) {
  const reducedMotion = useReducedMotion() === true;
  return (
    <div className="bg-muted relative grid aspect-video w-full place-items-center overflow-hidden rounded-lg border">
      {/* Shows until the player paints over it. */}
      <CirclePlay className="text-muted-foreground size-10" aria-hidden="true" />
      {video.kind === "embed" ? (
        <iframe
          src={video.src}
          title={title}
          className="absolute inset-0 size-full"
          allow="autoplay; encrypted-media; picture-in-picture; fullscreen"
          allowFullScreen
          referrerPolicy="strict-origin-when-cross-origin"
          // The host's player needs scripts and its own origin (cross-origin, so never ours).
          // It may open the video on its site in a new tab, but never navigate FormFuel.
          // oxlint-disable-next-line react/iframe-missing-sandbox -- cross-origin player, see above
          sandbox="allow-scripts allow-same-origin allow-presentation allow-popups allow-popups-to-escape-sandbox"
        />
      ) : (
        // oxlint-disable-next-line jsx-a11y/media-has-caption -- form demos have no speech to caption
        <video
          src={video.src}
          title={title}
          aria-label={title}
          className="absolute inset-0 size-full object-contain"
          controls
          // Licensed library clips stream only: no download, cast or picture-in-picture.
          controlsList="nodownload noremoteplayback"
          disablePictureInPicture
          onContextMenu={(event) => event.preventDefault()}
          // With reduced motion the clip waits for a tap on play and stops at the end.
          autoPlay={!reducedMotion}
          loop={!reducedMotion}
          muted
          playsInline
          preload="metadata"
        />
      )}
    </div>
  );
}

/** An exercise's playable demos: its library animation and its video, either may be missing. */
export function demoSources(
  videoUrl: string | null,
  animationClip: string | null | undefined,
): { video: ExerciseVideo | null; animation: ExerciseVideo | null } {
  const video = parseExerciseVideo(videoUrl, { libraryBaseUrl: LIBRARY_BASE_URL });
  const animation =
    animationClip && isLibraryClip(animationClip)
      ? parseExerciseVideo(animationClip, { libraryBaseUrl: LIBRARY_BASE_URL })
      : null;
  return { video, animation };
}

/** Whether an exercise has any demo to play. */
export function hasExerciseDemo(
  videoUrl: string | null,
  animationClip: string | null | undefined,
): boolean {
  const { video, animation } = demoSources(videoUrl, animationClip);
  return Boolean(video || animation);
}

type DemoSource = "animation" | "video";

/**
 * The demo already playing, for live mode where it must be one tap away (PRD §7). Shows one
 * player; when the exercise has both an animation and a video, a switch picks which (the silent,
 * lighter animation first). The close button gets focus on open so it's reachable at once.
 * Offline, a note replaces the player. Renders nothing when there is no demo.
 */
export function InlineDemo({
  name,
  videoUrl,
  animationClip,
  onClose,
  className,
}: {
  name: string;
  videoUrl: string | null;
  animationClip?: string | null;
  onClose: () => void;
  className?: string;
}) {
  const t = useTranslations("ExerciseDemo");
  const online = useOnline();
  const closeRef = useRef<HTMLButtonElement>(null);
  const { video, animation } = demoSources(videoUrl, animationClip);
  const [source, setSource] = useState<DemoSource>(animation ? "animation" : "video");
  useEffect(() => {
    closeRef.current?.focus({ preventScroll: true });
  }, []);
  if (!video && !animation) return null;
  const shown = source === "animation" ? (animation ?? video) : (video ?? animation);
  const shownIsAnimation = shown === animation;

  return (
    <div className={cn("flex flex-col gap-2", className)}>
      <div className="relative">
        {online ? (
          <DemoPlayer
            key={shown!.src}
            video={shown!}
            title={t(shownIsAnimation ? "animationTitle" : "playerTitle", { name })}
          />
        ) : (
          <div className="bg-muted aspect-video w-full rounded-lg border" />
        )}
        {/* Kept mounted so the note is announced when the connection drops. */}
        <output className="text-muted-foreground absolute inset-0 grid place-items-center px-14 text-center text-base empty:hidden md:text-sm">
          {online ? null : t("offline")}
        </output>
        <Button
          ref={closeRef}
          type="button"
          variant="ghost"
          size="icon"
          data-demo-close=""
          className="bg-background/80 hover:bg-background dark:hover:bg-background absolute top-1.5 right-1.5 size-12 rounded-full backdrop-blur-sm lg:size-12"
          aria-label={t("hideFor", { name })}
          onClick={onClose}
        >
          <X className="size-5" aria-hidden="true" />
        </Button>
      </div>
      {video && animation && (
        <ToggleGroup
          aria-label={t("source")}
          value={[source]}
          onValueChange={(value) => {
            const next = value[0] as DemoSource | undefined;
            if (next) setSource(next);
          }}
          className="bg-background grid w-full grid-cols-2 gap-1 rounded-xl border p-1"
        >
          {(["animation", "video"] as const).map((option) => (
            <ToggleGroupItem
              key={option}
              value={option}
              className="text-muted-foreground aria-pressed:bg-primary aria-pressed:text-primary-foreground hover:text-foreground h-12 rounded-lg text-base font-semibold transition-colors md:text-sm lg:h-12"
            >
              {t(option)}
            </ToggleGroupItem>
          ))}
        </ToggleGroup>
      )}
    </div>
  );
}

/**
 * "Watch demo" for an exercise with a video or a library animation (PRD §7). Nothing loads until
 * the tap: the players are only rendered then, and they start muted. When an exercise has both,
 * the looping animation and the video show together (side by side when their box is wide enough). YouTube and
 * Vimeo play inline in the app; their player can only open the video on its own site in a new tab
 * when the person taps the host's own link, never by navigating FormFuel. Hiding the demo unmounts
 * the players, which stops playback. Offline, a note replaces them until the connection returns.
 * Renders nothing when the exercise has no usable video or animation.
 */
export function ExerciseDemo({
  name,
  videoUrl,
  animationClip,
  className,
  buttonClassName,
}: {
  name: string;
  videoUrl: string | null;
  /** A library clip's file name; data cached before clips existed may lack it. */
  animationClip?: string | null;
  className?: string;
  /** Live mode makes the button a 48 px target on every layout. */
  buttonClassName?: string;
}) {
  const t = useTranslations("ExerciseDemo");
  const [open, setOpen] = useState(false);
  const online = useOnline();
  const playerId = useId();
  const { video, animation } = demoSources(videoUrl, animationClip);
  if (!video && !animation) return null;
  const both = Boolean(video && animation);

  return (
    <div className={cn("flex flex-col gap-2", className)}>
      <Button
        type="button"
        variant="outline"
        className={cn("h-11 gap-2 self-start lg:h-9", buttonClassName)}
        aria-expanded={open}
        aria-controls={playerId}
        onClick={() => setOpen(!open)}
      >
        {open ? (
          <X className="size-4" aria-hidden="true" />
        ) : (
          <CirclePlay className="size-4" aria-hidden="true" />
        )}
        {open ? t("hide") : t("watch")}
        {/* Several cards each have this button; the name tells them apart for screen readers. */}
        <span className="sr-only">{t("forExercise", { name })}</span>
      </Button>
      <div
        id={playerId}
        hidden={!open}
        className={cn("@container w-full", both ? "max-w-4xl" : "max-w-xl")}
      >
        {/* Kept mounted so the note is announced when it appears. */}
        <output className="text-muted-foreground block text-base empty:hidden md:text-sm">
          {open && !online ? t("offline") : null}
        </output>
        {open && online && (
          <div className={cn("grid gap-2", both && "@xl:grid-cols-2")}>
            {animation && <DemoPlayer video={animation} title={t("animationTitle", { name })} />}
            {video && <DemoPlayer video={video} title={t("playerTitle", { name })} />}
          </div>
        )}
      </div>
    </div>
  );
}
