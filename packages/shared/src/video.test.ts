import { describe, expect, it } from "vitest";
import { isLibraryClip, parseExerciseVideo } from "./video";

const YT_EMBED =
  "https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ?autoplay=1&mute=1&playsinline=1&rel=0";

describe("parseExerciseVideo", () => {
  it("reads the common YouTube link shapes into a muted, privacy-enhanced embed", () => {
    for (const url of [
      "https://www.youtube.com/watch?v=dQw4w9WgXcQ",
      "https://youtube.com/watch?v=dQw4w9WgXcQ&t=30s",
      "https://m.youtube.com/watch?v=dQw4w9WgXcQ",
      "https://youtu.be/dQw4w9WgXcQ?si=abc",
      "https://www.youtube.com/shorts/dQw4w9WgXcQ",
      "https://www.youtube.com/embed/dQw4w9WgXcQ",
      " https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ ",
    ]) {
      expect(parseExerciseVideo(url)).toEqual({
        kind: "embed",
        provider: "youtube",
        src: YT_EMBED,
      });
    }
  });

  it("reads Vimeo links into a muted embed", () => {
    const expected = {
      kind: "embed",
      provider: "vimeo",
      src: "https://player.vimeo.com/video/76979871?autoplay=1&muted=1&playsinline=1&dnt=1",
    };
    expect(parseExerciseVideo("https://vimeo.com/76979871")).toEqual(expected);
    expect(parseExerciseVideo("https://player.vimeo.com/video/76979871")).toEqual(expected);
  });

  it("keeps the privacy hash of an unlisted Vimeo video", () => {
    const src =
      "https://player.vimeo.com/video/76979871?h=8f3a2b1c&autoplay=1&muted=1&playsinline=1&dnt=1";
    expect(parseExerciseVideo("https://vimeo.com/76979871/8f3a2b1c")?.src).toBe(src);
    expect(parseExerciseVideo("https://player.vimeo.com/video/76979871?h=8f3a2b1c")?.src).toBe(src);
    expect(parseExerciseVideo("https://vimeo.com/76979871/not-a-hash!")).toBeNull();
  });

  it("accepts an https video file, such as one in Supabase Storage", () => {
    const src = "https://abc.supabase.co/storage/v1/object/public/demos/back-squat.mp4";
    expect(parseExerciseVideo(src)).toEqual({ kind: "file", src });
  });

  it("ignores empty, malformed, insecure and unknown links", () => {
    for (const url of [
      null,
      undefined,
      "",
      "not a url",
      "http://www.youtube.com/watch?v=dQw4w9WgXcQ",
      "javascript:alert(1)",
      "https://evil.example/watch?v=dQw4w9WgXcQ",
      "https://youtube.com.evil.example/watch?v=dQw4w9WgXcQ",
      "https://www.youtube.com/watch?v=short",
      "https://www.youtube.com/watch?v=dQw4w9WgXcQ%22onload",
      "https://vimeo.com/channels/staffpicks",
      "https://user:pass@example.com/demo.mp4",
      "https://example.com/demo.html",
      "https://example.com/demo.mov",
    ]) {
      expect(parseExerciseVideo(url)).toBeNull();
    }
  });

  it("resolves a library clip file name only against the clip bucket", () => {
    const base = "https://abc.supabase.co/storage/v1/object/public/formfuel-exercise-videos/";
    expect(parseExerciseVideo("pull-up.mp4", { libraryBaseUrl: base })).toEqual({
      kind: "file",
      src: "https://abc.supabase.co/storage/v1/object/public/formfuel-exercise-videos/pull-up.mp4",
    });
    // Without the bucket (a coach's input, or no Supabase URL configured) it is not a video.
    expect(parseExerciseVideo("pull-up.mp4")).toBeNull();
    for (const name of ["../pull-up.mp4", "Pull-Up.mp4", "pull up.mp4", "pull-up.mov", "a/b.mp4"]) {
      expect(isLibraryClip(name)).toBe(false);
      expect(parseExerciseVideo(name, { libraryBaseUrl: base })).toBeNull();
    }
  });
});
