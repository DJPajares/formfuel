import Share2 from "lucide-react-native/icons/share-2";
import { useState } from "react";
import { Platform, Share, Text, View } from "react-native";
import { useFormatter, useTranslations } from "use-intl";
import { useAccount } from "../../lib/account";
import { createInvite, type Invite } from "../../lib/clients";
import { inviteUrl } from "../../lib/web";
import { Button } from "../button";
import { Field, FieldError } from "../field";
import { Sheet, SheetBody } from "../sheet";

/** Makes a single-use invite link, named or not, and shares it (PRD §14.1). */
export function InviteSheet({ onClose }: { onClose: () => void }) {
  const t = useTranslations("Invite");
  const format = useFormatter();
  const { account } = useAccount();
  const [name, setName] = useState("");
  const [invite, setInvite] = useState<Invite | null>(null);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState<"create" | "share" | null>(null);

  async function create() {
    if (busy) return;
    setBusy(true);
    setFailed(null);
    const made = await createInvite(account.id, name);
    setBusy(false);
    if (made) setInvite(made);
    else setFailed("create");
  }

  if (invite) {
    const url = inviteUrl(invite.token);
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
              // Android has only text to share; iOS shows a link as one.
              Share.share(Platform.OS === "ios" ? { url } : { message: url }).catch(() =>
                setFailed("share"),
              );
            }}
          />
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
