import type { ReactNode } from "react";
import { useTranslations } from "use-intl";
import { Sheet } from "../sheet";

export function FoodSheet({
  title,
  description,
  onClose,
  children,
}: {
  title: string;
  description: string;
  onClose: () => void;
  children: ReactNode;
}) {
  const t = useTranslations("Nutrition");
  return (
    <Sheet title={title} description={description} closeLabel={t("close")} onClose={onClose}>
      {children}
    </Sheet>
  );
}
