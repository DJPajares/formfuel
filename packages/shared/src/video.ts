/**
 * Optional exercise demo videos (PRD §7). A stored `videoUrl` is turned into something a player can
 * load only when the user taps "Watch demo". Only known hosts are embedded; any other URL is ignored,
 * so a bad or hostile link never ends up in an iframe.
 */
export type ExerciseVideo =
  { kind: "embed"; provider: "youtube" | "vimeo"; src: string } | { kind: "file"; src: string };

/** The WHATWG URL parser, present in every runtime FormFuel targets; typed here because shared has no DOM or Node lib. */
interface ParsedUrl {
  protocol: string;
  hostname: string;
  pathname: string;
  username: string;
  password: string;
  href: string;
  searchParams: { get(name: string): string | null };
}
const { URL: UrlParser } = globalThis as unknown as { URL: new (input: string) => ParsedUrl };

const YOUTUBE_ID = /^[\w-]{11}$/;
const VIMEO_ID = /^\d+$/;
// Formats every target browser plays; QuickTime .mov often fails on Chrome and Firefox.
const VIDEO_FILE = /\.(mp4|webm|m4v)$/i;
const VIMEO_HASH = /^[\da-f]+$/i;

function youtubeId(url: ParsedUrl): string | null {
  const host = url.hostname.replace(/^(www\.|m\.)/, "");
  let id: string | null = null;
  if (host === "youtu.be") {
    id = url.pathname.slice(1).split("/")[0] ?? null;
  } else if (host === "youtube.com" || host === "youtube-nocookie.com") {
    const [first, second] = url.pathname.slice(1).split("/");
    if (first === "watch") id = url.searchParams.get("v");
    else if (first === "embed" || first === "shorts" || first === "live") id = second ?? null;
  }
  return id && YOUTUBE_ID.test(id) ? id : null;
}

/** The Vimeo id, plus the privacy hash of an unlisted video (`vimeo.com/<id>/<hash>` or `?h=`). */
function vimeoVideo(url: ParsedUrl): { id: string; hash: string | null } | null {
  const host = url.hostname.replace(/^www\./, "");
  const parts = url.pathname.slice(1).split("/");
  let id: string | undefined;
  let hash: string | null | undefined = url.searchParams.get("h");
  if (host === "vimeo.com") {
    id = parts[0];
    hash ??= parts[1] || null;
  } else if (host === "player.vimeo.com" && parts[0] === "video") {
    id = parts[1];
  }
  if (!id || !VIMEO_ID.test(id)) return null;
  if (hash && !VIMEO_HASH.test(hash)) return null;
  return { id, hash: hash || null };
}

/**
 * Parses a stored demo video URL: a YouTube or Vimeo link, or an https link to a video file (such
 * as Supabase Storage). Returns null for anything else.
 *
 * Embeds start muted when they load, because loading happens on the user's tap: the demo plays
 * without sound until the user turns it up (PRD §7, never autoplay with sound).
 */
export function parseExerciseVideo(raw: string | null | undefined): ExerciseVideo | null {
  if (!raw) return null;
  let url: ParsedUrl;
  try {
    url = new UrlParser(raw.trim());
  } catch {
    return null;
  }
  if (url.protocol !== "https:" || url.username || url.password) return null;

  const yt = youtubeId(url);
  if (yt) {
    return {
      kind: "embed",
      provider: "youtube",
      src: `https://www.youtube-nocookie.com/embed/${yt}?autoplay=1&mute=1&playsinline=1&rel=0`,
    };
  }
  const vimeo = vimeoVideo(url);
  if (vimeo) {
    const hash = vimeo.hash ? `h=${vimeo.hash}&` : "";
    return {
      kind: "embed",
      provider: "vimeo",
      src: `https://player.vimeo.com/video/${vimeo.id}?${hash}autoplay=1&muted=1&playsinline=1&dnt=1`,
    };
  }
  if (VIDEO_FILE.test(url.pathname)) return { kind: "file", src: url.href };
  return null;
}
