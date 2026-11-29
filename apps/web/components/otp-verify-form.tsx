"use client";

import { useTranslations } from "next-intl";
import { type FormEvent, useState } from "react";
import { ErrorNotice } from "@/components/error-notice";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { focusOnMount, isConnectionError, isRateLimited } from "@/lib/auth-errors";
import { getSupabase } from "@/lib/supabase/client";

type VerifyStatus =
  "idle" | "verifying" | "resending" | "invalidCode" | "resendFailed" | "rateLimited" | "offline";

interface OtpVerifyFormProps {
  email: string;
  type: "signup" | "recovery";
  initialNotice?: string | undefined;
  backLabel: string;
  onVerified: () => void;
  onBack: () => void;
}

/** Shared emailed one-time code verification step for sign-up confirmation and password reset. */
export function OtpVerifyForm({
  email,
  type,
  initialNotice,
  backLabel,
  onVerified,
  onBack,
}: OtpVerifyFormProps) {
  const t = useTranslations("Auth");
  const [code, setCode] = useState("");
  const [status, setStatus] = useState<VerifyStatus>("idle");
  const [notice, setNotice] = useState<string | undefined>(initialNotice);

  async function verify(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const token = code.replace(/\s+/g, "");
    if (!token) {
      setStatus("invalidCode");
      return;
    }
    setStatus("verifying");
    setNotice(undefined);
    try {
      const { error } = await getSupabase().auth.verifyOtp({
        email,
        token,
        type,
      });
      if (!error) {
        onVerified();
        return;
      }
      if (isRateLimited(error)) return setStatus("rateLimited");
      setStatus(isConnectionError(error) ? "offline" : "invalidCode");
    } catch (error) {
      setStatus(isConnectionError(error) ? "offline" : "invalidCode");
    }
  }

  async function resendCode() {
    setStatus("resending");
    setNotice(undefined);
    try {
      const { error } =
        type === "signup"
          ? await getSupabase().auth.resend({ type: "signup", email })
          : await getSupabase().auth.resetPasswordForEmail(email);
      if (!error) {
        setStatus("idle");
        setNotice(t("codeResent"));
        return;
      }
      if (isRateLimited(error)) return setStatus("rateLimited");
      setStatus(isConnectionError(error) ? "offline" : "resendFailed");
    } catch (error) {
      setStatus(isConnectionError(error) ? "offline" : "resendFailed");
    }
  }

  const error =
    status === "invalidCode" ||
    status === "resendFailed" ||
    status === "rateLimited" ||
    status === "offline"
      ? t(status)
      : null;
  const codeInvalid = status === "invalidCode";
  const busy = status === "verifying" || status === "resending";

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-2">
        <h1
          ref={focusOnMount}
          tabIndex={-1}
          className="text-2xl font-semibold tracking-tight outline-none"
        >
          {type === "signup" ? t("verifySignupTitle") : t("verifyRecoveryTitle")}
        </h1>
        <p className="text-muted-foreground">{t("verifyBody", { email })}</p>
      </div>

      {error && <ErrorNotice id="otp-error">{error}</ErrorNotice>}
      {notice && !error && <output className="text-muted-foreground text-sm">{notice}</output>}

      <form className="flex flex-col gap-3" onSubmit={verify}>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="otp-code">{t("codeLabel")}</Label>
          <Input
            id="otp-code"
            name="code"
            type="text"
            inputMode="numeric"
            autoComplete="one-time-code"
            pattern="[0-9\s]*"
            required
            disabled={busy}
            placeholder={t("codePlaceholder")}
            className="h-11 text-base tracking-widest tabular-nums md:text-base"
            aria-invalid={codeInvalid || undefined}
            aria-describedby={codeInvalid ? "otp-error" : undefined}
            value={code}
            onChange={(event) => setCode(event.target.value)}
          />
        </div>
        <Button
          type="submit"
          size="lg"
          className="h-11 w-full"
          focusableWhenDisabled
          disabled={busy}
        >
          {status === "verifying" ? t("verifying") : t("verifyButton")}
        </Button>
      </form>

      <div className="flex flex-col gap-2">
        <Button
          type="button"
          variant="outline"
          className="h-11 w-full"
          focusableWhenDisabled
          disabled={busy}
          onClick={() => void resendCode()}
        >
          {status === "resending" ? t("resendingCode") : t("resendCode")}
        </Button>
        <Button
          type="button"
          variant="ghost"
          className="h-11 w-full"
          disabled={busy}
          onClick={onBack}
        >
          {backLabel}
        </Button>
      </div>
    </div>
  );
}
