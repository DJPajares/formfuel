import {
  EXERCISE_VIDEO_BUCKET,
  type ExerciseVideo,
  isLibraryClip,
  parseExerciseVideo,
} from "@formfuel/shared";
import { useEvent } from "expo";
import Constants from "expo-constants";
import { useNetworkState } from "expo-network";
import { useVideoPlayer, VideoView } from "expo-video";
import EyeOff from "lucide-react-native/icons/eye-off";
import CirclePlay from "lucide-react-native/icons/circle-play";
import Play from "lucide-react-native/icons/play";
import { useEffect, useState } from "react";
import { AccessibilityInfo, ActivityIndicator, Linking, Platform, View } from "react-native";
import { Text } from "./text";
import { WebView } from "react-native-webview";
import { useTranslations } from "use-intl";
import { Button } from "./button";
import { Choices } from "./choices";
import { useColors } from "./colors";
import { SpokenText } from "./spoken-text";

/** An exercise with what it can be shown with; copies saved before clips existed may lack one. */
export type Demonstrated = {
  name: string;
  videoUrl: string | null;
  animationClip?: string | null;
};

const LIBRARY_BASE_URL = `${process.env.EXPO_PUBLIC_SUPABASE_URL}/storage/v1/object/public/${EXERCISE_VIDEO_BUCKET}`;

function sourcesOf({ videoUrl, animationClip }: Omit<Demonstrated, "name">) {
  const options = { libraryBaseUrl: LIBRARY_BASE_URL };
  return {
    animation:
      animationClip && isLibraryClip(animationClip)
        ? parseExerciseVideo(animationClip, options)
        : null,
    video: parseExerciseVideo(videoUrl, options),
  };
}

export function hasDemo(exercise: Omit<Demonstrated, "name">): boolean {
  const { animation, video } = sourcesOf(exercise);
  return Boolean(animation ?? video);
}

/** "Demo" on an exercise in a list, when it has one. */
export function DemoTag({ exercise }: { exercise: Omit<Demonstrated, "name"> }) {
  const t = useTranslations("ExerciseDemo");
  const colors = useColors();
  if (!hasDemo(exercise)) return null;
  return (
    <View className="flex-row items-center gap-1">
      <CirclePlay size={14} color={colors.primary} />
      <Text className="text-sm text-primary">{t("tag")}</Text>
    </View>
  );
}

/**
 * "Play demo", which puts the exercise's animation or video in its place, already playing (PRD §7).
 * Nothing loads before the tap. Give it the exercise's id as `key`, so that another exercise starts
 * closed.
 */
export function ExerciseDemo({ exercise }: { exercise: Demonstrated }) {
  const [open, setOpen] = useState(false);
  if (!hasDemo(exercise)) return null;
  if (open) return <InlineDemo exercise={exercise} onClose={() => setOpen(false)} />;
  return (
    <View className="flex-row">
      <PlayDemo name={exercise.name} onPress={() => setOpen(true)} />
    </View>
  );
}

export function PlayDemo({
  name,
  filled = false,
  onPress,
}: {
  name: string;
  /** The main button, as wide as its label. */
  filled?: boolean;
  onPress: () => void;
}) {
  const t = useTranslations("ExerciseDemo");
  return (
    <Button
      fit={filled}
      variant={filled ? "primary" : "outline"}
      solid
      icon={Play}
      label={t("play")}
      accessibilityLabel={t("playFor", { name })}
      onPress={onPress}
    />
  );
}

/** The demo playing, and a switch when there is both an animation and a video. */
export function InlineDemo({ exercise, onClose }: { exercise: Demonstrated; onClose: () => void }) {
  const t = useTranslations("ExerciseDemo");
  const offline = useNetworkState().isInternetReachable === false;
  const { animation, video } = sourcesOf(exercise);
  // The animation first: it is silent and lighter.
  const [source, setSource] = useState<"animation" | "video">(animation ? "animation" : "video");
  const shown = source === "animation" ? animation : video;
  if (!shown) return null;
  const title = t(source === "animation" ? "animationTitle" : "playerTitle", {
    name: exercise.name,
  });
  return (
    <View className="gap-2">
      {/* YouTube asks for a player at least 200 high. */}
      <View className="aspect-video min-h-50 w-full overflow-hidden rounded-xl border border-border bg-muted">
        {offline ? (
          <Message text={t("offline")} />
        ) : shown.kind === "embed" ? (
          <EmbeddedPlayer key={shown.src} video={shown} title={title} />
        ) : (
          <ClipPlayer key={shown.src} src={shown.src} title={title} />
        )}
      </View>
      {animation && video && (
        <Choices
          label={t("source")}
          options={[
            { value: "animation", label: t("animation") },
            { value: "video", label: t("video") },
          ]}
          value={source}
          onChange={setSource}
        />
      )}
      {/* Below the player: YouTube allows nothing on top of it. */}
      <View className="flex-row">
        <Button
          variant="ghost"
          icon={EyeOff}
          label={t("hide")}
          accessibilityLabel={t("hideFor", { name: exercise.name })}
          onPress={onClose}
        />
      </View>
    </View>
  );
}

function Message({ text }: { text: string }) {
  return (
    <View className="flex-1 items-center justify-center px-6">
      <SpokenText urgent className="text-center text-base text-muted-foreground">
        {text}
      </SpokenText>
    </View>
  );
}

function Loading() {
  const t = useTranslations("States");
  const colors = useColors();
  return (
    <View className="absolute inset-0 items-center justify-center">
      <ActivityIndicator accessibilityLabel={t("loading")} color={colors.primary} />
    </View>
  );
}

/** A clip that loops without sound. With reduced motion it waits for a tap and stops at the end. */
function ClipPlayer({ src, title }: { src: string; title: string }) {
  const t = useTranslations("ExerciseDemo");
  const player = useVideoPlayer({ uri: src, useCaching: true }, (made) => {
    made.muted = true;
    // Never stops the music someone trains to.
    made.audioMixingMode = "mixWithOthers";
  });
  const { status } = useEvent(player, "statusChange", { status: player.status });
  useEffect(() => {
    let left = false;
    void AccessibilityInfo.isReduceMotionEnabled().then((still) => {
      if (left || still) return;
      player.loop = true;
      player.play();
    });
    return () => {
      left = true;
    };
  }, [player]);
  if (status === "error") return <Message text={t("failed")} />;
  return (
    <>
      <VideoView
        accessibilityLabel={title}
        player={player}
        // Keeps the rounded corners, and its place while the screen scrolls.
        surfaceType="textureView"
        contentFit="contain"
        style={{ flex: 1 }}
      />
      {status === "loading" && <Loading />}
    </>
  );
}

/** YouTube refuses to play in an app that doesn't say which one it is, by its store id. */
const APP_ID =
  Platform.OS === "ios"
    ? Constants.expoConfig?.ios?.bundleIdentifier
    : Constants.expoConfig?.android?.package;

function openOutside(url: string) {
  if (url.startsWith("https://")) void Linking.openURL(url).catch(() => {});
}

/** The host's own player. Its links open in the browser, never in the app. */
function EmbeddedPlayer({
  video: { src, provider },
  title,
}: {
  video: Extract<ExerciseVideo, { kind: "embed" }>;
  title: string;
}) {
  const t = useTranslations("ExerciseDemo");
  const [state, setState] = useState<"loading" | "ready" | "failed">("loading");
  if (state === "failed") return <Message text={t("failed")} />;
  return (
    <>
      <WebView
        accessibilityLabel={title}
        source={{
          // A full-screen player would open behind a sheet.
          uri: provider === "youtube" ? `${src}&fs=0` : src,
          headers: { Referer: `https://${APP_ID}` },
        }}
        // The tap on "Play demo" was the go-ahead, and the player starts muted.
        mediaPlaybackRequiresUserAction={false}
        allowsInlineMediaPlayback
        // Every address goes through the check below, so none is handed to another app unasked.
        originWhitelist={["*"]}
        onShouldStartLoadWithRequest={({ url, isTopFrame }) => {
          if (isTopFrame === false || url === "about:blank") return true;
          if (new URL(url).origin === new URL(src).origin) return true;
          openOutside(url);
          return false;
        }}
        onOpenWindow={({ nativeEvent }) => openOutside(nativeEvent.targetUrl)}
        onLoadEnd={() => setState((last) => (last === "failed" ? last : "ready"))}
        onError={() => setState("failed")}
        onRenderProcessGone={() => setState("failed")}
        style={{ flex: 1, backgroundColor: "transparent" }}
      />
      {state === "loading" && <Loading />}
    </>
  );
}
