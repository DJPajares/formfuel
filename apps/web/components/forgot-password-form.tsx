"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { type FormEvent, useState } from "react";
import { ErrorNotice } from "@/components/error-notice";
import { OtpVerifyForm } from "@/components/otp-verify-form";
import { PasswordInput } from "@/components/password-input";
import { Button, buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  focusOnMount,
  isConnectionError,
  isRateLimited,
  isSamePassword,
  isWeakPassword,
} from "@/lib/auth-errors";
import { getSupabase } from "@/lib/supabase/client";
import { isAuthConfigured } from "@/lib/supabase/env";

type Step = "request" | "verify" | "newPassword";
type Status =
  | "idle"
  | "submitting"
  | "sendFailed"
  | "updateFailed"
  | "weakPassword"
  | "samePassword"
  | "rateLimited"
  | "offline";

/** Password reset flow: request an emailed code, verify it, then set a new password. */
export function ForgotPasswordForm() {
  const t = useTranslations("ForgotPassword");
  const tAuth = useTranslations("Auth");
  const tSignIn = useTranslations("SignIn");
  const tAccount = useTranslations("Account");
  const router = useRouter();
  const [step, setStep] = useState<Step>("request");
  const [email, setEmail] = useState("");
  const [submittedEmail, setSubmittedEmail] = useState("");
  const [password, setPassword] = useState("");
  const [status, setStatus] = useState<Status>("idle");
  const [returned, setReturned] = useState(false);

  const requestHeader = (
    <div className="flex flex-col gap-2">
      <h1
        ref={returned ? focusOnMount : undefined}
        tabIndex={returned ? -1 : undefined}
        className="text-2xl font-semibold tracking-tight outline-none"
      >
        {t("title")}
      </h1>
      <p className="text-muted-foreground">{t("intro")}</p>
    </div>
  );

  if (!isAuthConfigured) {
    return (
      <div className="flex flex-col gap-6">
        {requestHeader}
        <div className="flex flex-col gap-4">
          <p className="text-muted-foreground text-sm">{tAccount("notConfigured")}</p>
          <Link
            href="/"
            className={buttonVariants({ variant: "outline", className: "h-11 w-full" })}
          >
            {tSignIn("backHome")}
          </Link>
        </div>
      </div>
    );
  }

  if (step === "verify") {
    return (
      <OtpVerifyForm
        email={submittedEmail}
        type="recovery"
        backLabel={tAuth("useDifferentEmail")}
        onVerified={() => {
          setStatus("idle");
          setStep("newPassword");
        }}
        onBack={() => {
          setReturned(true);
          setStatus("idle");
          setStep("request");
        }}
      />
    );
  }

  async function requestCode(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const trimmed = email.trim();
    setStatus("submitting");
    try {
      const { error } = await getSupabase().auth.resetPasswordForEmail(trimmed);
      if (!error) {
        setSubmittedEmail(trimmed);
        setStatus("idle");
        setStep("verify");
        return;
      }
      if (isRateLimited(error)) return setStatus("rateLimited");
      setStatus(isConnectionError(error) ? "offline" : "sendFailed");
    } catch (error) {
      setStatus(isConnectionError(error) ? "offline" : "sendFailed");
    }
  }

  async function updatePassword(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setStatus("submitting");
    try {
      const { error } = await getSupabase().auth.updateUser({ password });
      if (!error) {
        setPassword("");
        router.replace("/");
        return;
      }
      if (isWeakPassword(error)) return setStatus("weakPassword");
      if (isSamePassword(error)) return setStatus("samePassword");
      if (isRateLimited(error)) return setStatus("rateLimited");
      setStatus(isConnectionError(error) ? "offline" : "updateFailed");
    } catch (error) {
      setStatus(isConnectionError(error) ? "offline" : "updateFailed");
    }
  }

  const busy = status === "submitting";
  const error =
    status === "sendFailed" || status === "updateFailed" || status === "samePassword"
      ? t(status)
      : status === "weakPassword" || status === "rateLimited" || status === "offline"
        ? tAuth(status)
        : null;

  if (step === "newPassword") {
    const passwordInvalid = status === "weakPassword" || status === "samePassword";
    return (
      <div className="flex flex-col gap-6">
        <div className="flex flex-col gap-2">
          <h1
            ref={focusOnMount}
            tabIndex={-1}
            className="text-2xl font-semibold tracking-tight outline-none"
          >
            {t("newPasswordTitle")}
          </h1>
          <p className="text-muted-foreground">{t("newPasswordIntro")}</p>
        </div>
        {error && <ErrorNotice id="reset-error">{error}</ErrorNotice>}
        <form className="flex flex-col gap-4" onSubmit={updatePassword}>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="new-password">{t("newPasswordLabel")}</Label>
            <PasswordInput
              id="new-password"
              name="password"
              autoComplete="new-password"
              required
              disabled={busy}
              aria-invalid={passwordInvalid || undefined}
              aria-describedby={passwordInvalid ? "reset-error" : undefined}
              value={password}
              onChange={(event) => setPassword(event.target.value)}
            />
          </div>
          <Button
            type="submit"
            size="lg"
            className="h-11 w-full"
            focusableWhenDisabled
            disabled={busy}
          >
            {busy ? t("updating") : t("updateSubmit")}
          </Button>
        </form>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-6">
      {requestHeader}
      {error && <ErrorNotice id="reset-error">{error}</ErrorNotice>}
      <form className="flex flex-col gap-4" onSubmit={requestCode}>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="email">{tAuth("emailLabel")}</Label>
          <Input
            id="email"
            name="email"
            type="email"
            inputMode="email"
            autoComplete="email"
            required
            disabled={busy}
            placeholder={tAuth("emailPlaceholder")}
            className="h-11 text-base md:text-base"
            aria-invalid={status === "sendFailed" || undefined}
            aria-describedby={status === "sendFailed" ? "reset-error" : undefined}
            value={email}
            onChange={(event) => setEmail(event.target.value)}
          />
        </div>
        <Button
          type="submit"
          size="lg"
          className="h-11 w-full"
          focusableWhenDisabled
          disabled={busy}
        >
          {busy ? t("sending") : t("sendCode")}
        </Button>
      </form>
      <Link
        href="/sign-in"
        className={buttonVariants({ variant: "ghost", className: "h-11 w-full" })}
      >
        {tAuth("backToSignIn")}
      </Link>
    </div>
  );
}
