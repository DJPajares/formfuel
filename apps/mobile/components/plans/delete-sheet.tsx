import { useState } from "react";
import { View } from "react-native";
import { useTranslations } from "use-intl";
import { Button } from "../button";
import { FieldError } from "../field";
import { Sheet } from "../sheet";

/** Asks before a plan is deleted, which can't be undone. */
export function DeleteSheet({
  title,
  onDelete,
  onClose,
}: {
  title: string;
  onDelete: () => Promise<void>;
  onClose: () => void;
}) {
  const t = useTranslations("Plan");
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  return (
    <Sheet
      title={t("deleteTitle", { title })}
      description={t("deleteBody")}
      closeLabel={t("cancel")}
      onClose={() => {
        if (!busy) onClose();
      }}
    >
      {failed && <FieldError>{t("deleteFailed")}</FieldError>}
      <View className="flex-row gap-3">
        <Button variant="outline" label={t("cancel")} disabled={busy} onPress={onClose} />
        <Button
          variant="danger"
          label={t(busy ? "deleting" : "delete")}
          disabled={busy}
          onPress={() => {
            setBusy(true);
            setFailed(false);
            onDelete().catch(() => {
              setFailed(true);
              setBusy(false);
            });
          }}
        />
      </View>
    </Sheet>
  );
}
