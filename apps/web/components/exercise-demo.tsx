"use client";

import { parseExerciseVideo } from "@formfuel/shared";
import { CirclePlay, X } from "lucide-react";
import { useTranslations } from "next-intl";
import { useId, useState, useSyncExternalStore } from "react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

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

/**
 * "Watch demo" for an exercise with a video (PRD §7). Nothing from the video host loads until the
 * tap: the player is only rendered then, and it starts muted. Hiding it unmounts the player, which
 * stops playback. Offline, a note replaces the player until the connection returns. Renders
 * nothing when the exercise has no usable video link.
 */
export function ExerciseDemo({
  name,
  videoUrl,
  className,
  buttonClassName,
}: {
  name: string;
  videoUrl: string | null;
  className?: string;
  /** Live mode makes the button a 48 px target on every layout. */
  buttonClassName?: string;
}) {
  const t = useTranslations("ExerciseDemo");
  const [open, setOpen] = useState(false);
  const online = useOnline();
  const playerId = useId();
  const video = parseExerciseVideo(videoUrl);
  if (!video) return null;

  const title = t("playerTitle", { name });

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
      <div id={playerId} hidden={!open} className="w-full max-w-xl">
        {/* Kept mounted so the note is announced when it appears. */}
        <output className="text-muted-foreground block text-base empty:hidden md:text-sm">
          {open && !online ? t("offline") : null}
        </output>
        {open && online && (
          <div className="bg-muted relative grid aspect-video w-full place-items-center overflow-hidden rounded-lg border">
            {/* Shows until the host's player paints over it. */}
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
                className="absolute inset-0 size-full"
                controls
                autoPlay
                muted
                playsInline
                preload="metadata"
              />
            )}
          </div>
        )}
      </div>
    </div>
  );
}
