"use client";

import { Eye, EyeOff } from "lucide-react";
import { useTranslations } from "next-intl";
import { type ChangeEvent, useState } from "react";
import { Input } from "@/components/ui/input";

interface PasswordInputProps {
  id: string;
  name: string;
  value: string;
  onChange: (event: ChangeEvent<HTMLInputElement>) => void;
  autoComplete: "current-password" | "new-password";
  required?: boolean;
  disabled?: boolean;
  "aria-invalid"?: boolean | undefined;
  "aria-describedby"?: string | undefined;
}

/** Password input with a show/hide toggle and accessible autocomplete hints. */
export function PasswordInput({
  id,
  name,
  value,
  onChange,
  autoComplete,
  required,
  disabled,
  "aria-invalid": ariaInvalid,
  "aria-describedby": ariaDescribedBy,
}: PasswordInputProps) {
  const t = useTranslations("Auth");
  const [visible, setVisible] = useState(false);

  return (
    <div className="relative">
      <Input
        id={id}
        name={name}
        type={visible ? "text" : "password"}
        autoComplete={autoComplete}
        required={required}
        disabled={disabled}
        className="h-11 pr-12 text-base md:text-base"
        aria-invalid={ariaInvalid}
        aria-describedby={ariaDescribedBy}
        value={value}
        onChange={onChange}
      />
      <button
        type="button"
        className="text-muted-foreground hover:text-foreground focus-visible:ring-ring absolute top-0 right-0 flex size-11 items-center justify-center rounded-r-md focus-visible:ring-3 focus-visible:outline-none disabled:pointer-events-none disabled:opacity-50"
        aria-label={visible ? t("hidePassword") : t("showPassword")}
        disabled={disabled}
        onClick={() => setVisible((prev) => !prev)}
      >
        {visible ? (
          <EyeOff className="size-4" aria-hidden="true" />
        ) : (
          <Eye className="size-4" aria-hidden="true" />
        )}
      </button>
    </div>
  );
}
