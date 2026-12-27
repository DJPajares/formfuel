import { router } from "expo-router";
import MessageCircle from "lucide-react-native/icons/message-circle";
import { View } from "react-native";
import { useTranslations } from "use-intl";
import type { useUnseenReplies } from "../lib/replies";
import { Button } from "./button";
import { useColors } from "./colors";
import { FieldError } from "./field";
import { SUMMARY_CARD } from "./summary";
import { Text } from "./text";

/** On Today: the coach's newest reply to a note, until it is put away (PRD §15). */
export function CoachReplyCard({
  unseen: { replies, putAway, notSaved },
}: {
  unseen: ReturnType<typeof useUnseenReplies>;
}) {
  const t = useTranslations("NoteReply");
  const colors = useColors();
  const reply = replies[0];
  if (!reply) return null;
  return (
    <View className={`gap-3 ${SUMMARY_CARD}`}>
      <View accessible className="flex-row items-start gap-3">
        <View className="size-10 items-center justify-center rounded-full bg-primary/15">
          <MessageCircle size={20} color={colors.primary} />
        </View>
        <View className="flex-1 gap-1">
          <Text className="text-base text-muted-foreground">
            {t("fromCoach", { name: reply.coachName || t("yourCoach"), more: replies.length - 1 })}
          </Text>
          <Text className="text-lg leading-6 font-semibold tracking-tight text-card-foreground">
            {reply.body}
          </Text>
          <Text numberOfLines={2} className="text-sm text-muted-foreground">
            {t("youWrote", { text: reply.note.body })}
          </Text>
        </View>
      </View>
      {notSaved && <FieldError>{t("failed")}</FieldError>}
      <View className="flex-row flex-wrap gap-2 md:pl-[52px]">
        <Button fit variant="secondary" label={t("gotIt")} onPress={() => void putAway(reply.id)} />
        <Button
          fit
          link
          variant="ghost"
          label={t("seeWorkout")}
          onPress={() =>
            router.push({
              pathname: "/workouts/[sessionId]",
              params: { sessionId: reply.session.id },
            })
          }
        />
      </View>
    </View>
  );
}
