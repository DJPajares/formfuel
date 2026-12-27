import { formatInviteCode } from "@formfuel/shared";
import Share2 from "lucide-react-native/icons/share-2";
import { useState } from "react";
import { Share, View } from "react-native";
import { Text } from "../text";
import { useFormatter, useTranslations } from "use-intl";
import { useAccount } from "../../lib/account";
import { createInvite, type Invite } from "../../lib/clients";
import { inviteUrl } from "../../lib/web";
import { CoachPlanUse } from "../coach-plan";
import { Button } from "../button";
import { Field, FieldError } from "../field";
import { Sheet, SheetBody } from "../sheet";

/**
 * Makes a single-use invite, named or not, and sends its link and code (PRD §14.1). The link opens on
 * any device, and the code can be typed on the web or in the app.
 */
export function InviteSheet({ onClose }: { onClose: () => void }) {
  const t = useTranslations("Invite");
  const tPlan = useTranslations("CoachPlan");
  const format = useFormatter();
  const { account } = useAccount();
  const [name, setName] = useState("");
  const [invite, setInvite] = useState<Invite | null>(null);
  const [full, setFull] = useState(false);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState<"create" | "share" | null>(null);

  async function create() {
    if (busy) return;
    setBusy(true);
    setFailed(null);
    const made = await createInvite(account.id, name);
    setBusy(false);
    if (made === "full") setFull(true);
    else if (made) setInvite(made);
    else setFailed("create");
  }

  if (invite) {
    const url = inviteUrl(invite.token);
    const code = formatInviteCode(invite.token);
    return (
      <Sheet
        title={
          invite.clientName ? t("readyTitleNamed", { name: invite.clientName }) : t("readyTitle")
        }
        description={t("readyBody", {
          date: format.dateTime(new Date(invite.expiresAt), {
            dateStyle: "medium",
            timeZone: new Intl.DateTimeFormat().resolvedOptions().timeZone,
          }),
        })}
        closeLabel={t("close")}
        onClose={onClose}
      >
        <SheetBody>
          <View className="items-center gap-1 rounded-2xl bg-surface p-4">
            <Text className="text-sm text-muted-foreground">{t("codeLabel")}</Text>
            <Text selectable className="text-2xl font-bold tracking-widest text-foreground">
              {code}
            </Text>
          </View>
          <Text
            selectable
            accessibilityLabel={`${t("linkLabel")}: ${url}`}
            className="rounded-xl border border-input p-4 text-base text-foreground"
          >
            {url}
          </Text>
        </SheetBody>
        {failed === "share" && <FieldError>{t("shareFailed")}</FieldError>}
        <View className="flex-row gap-3">
          <Button variant="outline" label={t("done")} onPress={onClose} />
          <Button
            icon={Share2}
            label={t("share")}
            onPress={() => {
              setFailed(null);
              Share.share({ message: t("message", { url, code }) }).catch(() => setFailed("share"));
            }}
          />
        </View>
      </Sheet>
    );
  }
  if (full) {
    return (
      <Sheet
        title={tPlan("fullTitle")}
        description={tPlan("full")}
        closeLabel={t("close")}
        onClose={onClose}
      >
        <SheetBody>
          <CoachPlanUse brief />
        </SheetBody>
        <View className="flex-row">
          <Button label={t("done")} onPress={onClose} />
        </View>
      </Sheet>
    );
  }
  return (
    <Sheet
      title={t("start")}
      description={t("nameHint")}
      closeLabel={t("close")}
      onClose={() => {
        if (!busy) onClose();
      }}
    >
      <SheetBody>
        <View className="flex-row">
          <Field
            label={t("nameLabel")}
            value={name}
            maxLength={80}
            autoCapitalize="words"
            returnKeyType="done"
            onChangeText={setName}
            onSubmitEditing={() => void create()}
          />
        </View>
      </SheetBody>
      {failed === "create" && <FieldError>{t("createFailed")}</FieldError>}
      <View className="flex-row gap-3">
        <Button variant="outline" label={t("cancel")} disabled={busy} onPress={onClose} />
        <Button
          label={t(busy ? "creating" : "create")}
          disabled={busy}
          onPress={() => void create()}
        />
      </View>
    </Sheet>
  );
}
