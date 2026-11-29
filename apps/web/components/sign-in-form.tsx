"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useTranslations } from "next-intl";
import { type FormEvent, Suspense, useState } from "react";
import { ErrorNotice } from "@/components/error-notice";
import { OtpVerifyForm } from "@/components/otp-verify-form";
import { PasswordInput } from "@/components/password-input";
import { Button, buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  focusOnMount,
  isConnectionError,
  isEmailNotConfirmed,
  isRateLimited,
} from "@/lib/auth-errors";
import { getSupabase } from "@/lib/supabase/client";
import { isAuthConfigured } from "@/lib/supabase/env";

type Status =
  | "idle"
  | "signingIn"
  | "resending"
  | "invalidCredentials"
  | "emailNotConfirmed"
  | "resendFailed"
  | "rateLimited"
  | "offline"
  | "google"
  | "googleFailed";

const callbackUrl = () => `${window.location.origin}/auth/callback`;

/** The callback sends a failed Google sign-in back with ?failed=1 (no personal data in the URL). */
function CallbackError() {
  const t = useTranslations("SignIn");
  if (!useSearchParams().has("failed")) return null;
  return <ErrorNotice>{t("callbackFailed")}</ErrorNotice>;
}

/** Email and password sign-in, with unconfirmed-email code verification and Google sign-in. */
export function SignInForm() {
  const t = useTranslations("SignIn");
  const tAuth = useTranslations("Auth");
  const tAccount = useTranslations("Account");
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [status, setStatus] = useState<Status>("idle");
  const [unconfirmedEmail, setUnconfirmedEmail] = useState<string | null>(null);
  const [verifyEmail, setVerifyEmail] = useState<string | null>(null);
  const [verifyNotice, setVerifyNotice] = useState<string | undefined>(undefined);
  const [returned, setReturned] = useState(false);

  const header = (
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
        {header}
        <div className="flex flex-col gap-4">
          <p className="text-muted-foreground text-sm">{tAccount("notConfigured")}</p>
          <Link
            href="/"
            className={buttonVariants({ variant: "outline", className: "h-11 w-full" })}
          >
            {t("backHome")}
          </Link>
        </div>
      </div>
    );
  }

  if (verifyEmail) {
    return (
      <OtpVerifyForm
        email={verifyEmail}
        type="signup"
        initialNotice={verifyNotice}
        backLabel={tAuth("backToSignIn")}
        onVerified={() => router.replace("/")}
        onBack={() => {
          setVerifyEmail(null);
          setVerifyNotice(undefined);
          setUnconfirmedEmail(null);
          setReturned(true);
          setStatus("idle");
        }}
      />
    );
  }

  async function signIn(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const trimmed = email.trim();
    setStatus("signingIn");
    setUnconfirmedEmail(null);
    try {
      const { error } = await getSupabase().auth.signInWithPassword({
        email: trimmed,
        password,
      });
      if (!error) {
        setPassword("");
        router.replace("/");
        return;
      }
      if (isEmailNotConfirmed(error)) {
        setUnconfirmedEmail(trimmed);
        setStatus("emailNotConfirmed");
        return;
      }
      if (isRateLimited(error)) return setStatus("rateLimited");
      setStatus(isConnectionError(error) ? "offline" : "invalidCredentials");
    } catch (error) {
      setStatus(isConnectionError(error) ? "offline" : "invalidCredentials");
    }
  }

  async function resendConfirmation() {
    if (!unconfirmedEmail) return;
    setStatus("resending");
    try {
      const { error } = await getSupabase().auth.resend({
        type: "signup",
        email: unconfirmedEmail,
      });
      if (!error) {
        setPassword("");
        setVerifyNotice(tAuth("codeResent"));
        setVerifyEmail(unconfirmedEmail);
        setStatus("idle");
        return;
      }
      if (isRateLimited(error)) return setStatus("rateLimited");
      setStatus(isConnectionError(error) ? "offline" : "resendFailed");
    } catch (error) {
      setStatus(isConnectionError(error) ? "offline" : "resendFailed");
    }
  }

  async function continueWithGoogle() {
    setStatus("google");
    try {
      const { error } = await getSupabase().auth.signInWithOAuth({
        provider: "google",
        options: { redirectTo: callbackUrl() },
      });
      if (error) setStatus(isConnectionError(error) ? "offline" : "googleFailed");
    } catch (error) {
      setStatus(isConnectionError(error) ? "offline" : "googleFailed");
    }
  }

  const error =
    status === "invalidCredentials" || status === "emailNotConfirmed" || status === "googleFailed"
      ? t(status)
      : status === "resendFailed" || status === "rateLimited" || status === "offline"
        ? tAuth(status)
        : null;
  const credentialsInvalid = status === "invalidCredentials";
  const busy = status === "signingIn" || status === "resending" || status === "google";

  return (
    <div className="flex flex-col gap-6">
      {header}
      {status === "idle" && (
        <Suspense>
          <CallbackError />
        </Suspense>
      )}
      {error && <ErrorNotice id="sign-in-error">{error}</ErrorNotice>}
      {unconfirmedEmail && (
        <div className="grid gap-2 sm:grid-cols-2">
          <Button
            type="button"
            variant="outline"
            className="h-11 w-full"
            disabled={busy}
            onClick={() => {
              setPassword("");
              setVerifyNotice(undefined);
              setVerifyEmail(unconfirmedEmail);
              setStatus("idle");
            }}
          >
            {t("enterCode")}
          </Button>
          <Button
            type="button"
            variant="outline"
            className="h-11 w-full"
            focusableWhenDisabled
            disabled={busy}
            onClick={() => void resendConfirmation()}
          >
            {status === "resending" ? tAuth("resendingCode") : tAuth("resendCode")}
          </Button>
        </div>
      )}
      <form className="flex flex-col gap-4" onSubmit={signIn}>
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
            aria-invalid={credentialsInvalid || undefined}
            aria-describedby={credentialsInvalid ? "sign-in-error" : undefined}
            value={email}
            onChange={(event) => setEmail(event.target.value)}
          />
        </div>
        <div className="flex flex-col gap-1.5">
          <div className="flex items-center justify-between gap-2">
            <Label htmlFor="password">{tAuth("passwordLabel")}</Label>
            <Link
              href="/forgot-password"
              className="text-muted-foreground hover:text-foreground focus-visible:ring-ring -my-2 inline-flex min-h-11 items-center rounded-sm px-1 text-sm underline-offset-4 hover:underline focus-visible:ring-3 focus-visible:outline-none"
            >
              {t("forgotPassword")}
            </Link>
          </div>
          <PasswordInput
            id="password"
            name="password"
            autoComplete="current-password"
            required
            disabled={busy}
            aria-invalid={credentialsInvalid || undefined}
            aria-describedby={credentialsInvalid ? "sign-in-error" : undefined}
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
          {status === "signingIn" ? t("signingIn") : t("submit")}
        </Button>
      </form>
      <p className="text-muted-foreground flex items-center gap-3 text-sm">
        <span className="bg-border h-px flex-1" aria-hidden="true" />
        {t("or")}
        <span className="bg-border h-px flex-1" aria-hidden="true" />
      </p>
      <Button
        type="button"
        variant="outline"
        size="lg"
        className="h-11 w-full"
        focusableWhenDisabled
        disabled={busy}
        onClick={() => void continueWithGoogle()}
      >
        {status === "google" ? t("googleStarting") : t("google")}
      </Button>
      <p className="text-muted-foreground flex flex-wrap items-center justify-center gap-1 text-sm">
        <span>{t("noAccount")}</span>
        <Link
          href="/sign-up"
          className="text-foreground focus-visible:ring-ring inline-flex min-h-11 items-center rounded-sm px-1 font-medium underline-offset-4 hover:underline focus-visible:ring-3 focus-visible:outline-none"
        >
          {t("createAccount")}
        </Link>
      </p>
    </div>
  );
}
