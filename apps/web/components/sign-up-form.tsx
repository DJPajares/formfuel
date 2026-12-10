"use client";

import { PROFILE_LIMITS } from "@formfuel/shared";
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
import { focusOnMount, isConnectionError, isRateLimited, isWeakPassword } from "@/lib/auth-errors";
import { startGoogleSignIn } from "@/lib/google-sign-in";
import { getSupabase } from "@/lib/supabase/client";
import { isAuthConfigured } from "@/lib/supabase/env";

type Status =
  | "idle"
  | "creating"
  | "noName"
  | "weakPassword"
  | "failed"
  | "rateLimited"
  | "offline"
  | "google"
  | "googleFailed"
  | "googleUnavailable";

/** Email and password sign-up followed by emailed one-time code confirmation. */
export function SignUpForm() {
  const t = useTranslations("SignUp");
  const tAuth = useTranslations("Auth");
  const tSignIn = useTranslations("SignIn");
  const tAccount = useTranslations("Account");
  const tName = useTranslations("DisplayName");
  const router = useRouter();
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [status, setStatus] = useState<Status>("idle");
  const [verifyEmail, setVerifyEmail] = useState<string | null>(null);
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
            {tSignIn("backHome")}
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
        backLabel={tAuth("useDifferentEmail")}
        onVerified={() => router.replace("/")}
        onBack={() => {
          setVerifyEmail(null);
          setReturned(true);
          setStatus("idle");
        }}
      />
    );
  }

  async function signUp(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const trimmed = email.trim();
    // `required` lets a name of only spaces through, and the API would then have no name.
    if (!name.trim()) return setStatus("noName");
    setStatus("creating");
    try {
      const { data, error } = await getSupabase().auth.signUp({
        email: trimmed,
        password,
        // The API takes this as the starting display name on the first signed-in request, as it
        // does Google's full_name.
        options: { data: { full_name: name.trim() } },
      });
      if (!error) {
        setPassword("");
        if (data.session) {
          router.replace("/");
          return;
        }
        setVerifyEmail(trimmed);
        setStatus("idle");
        return;
      }
      if (isWeakPassword(error)) return setStatus("weakPassword");
      if (isRateLimited(error)) return setStatus("rateLimited");
      setStatus(isConnectionError(error) ? "offline" : "failed");
    } catch (error) {
      setStatus(isConnectionError(error) ? "offline" : "failed");
    }
  }

  async function continueWithGoogle() {
    setStatus("google");
    const result = await startGoogleSignIn();
    if (result === "offline") setStatus("offline");
    else if (result === "unavailable") setStatus("googleUnavailable");
    else if (result === "failed") setStatus("googleFailed");
  }

  const error =
    status === "failed"
      ? t("failed")
      : status === "noName"
        ? t("noName")
        : status === "weakPassword" || status === "rateLimited" || status === "offline"
          ? tAuth(status)
          : null;
  const passwordInvalid = status === "weakPassword";
  const busy = status === "creating" || status === "google";

  return (
    <div className="flex flex-col gap-6">
      {header}
      {error && <ErrorNotice id="sign-up-error">{error}</ErrorNotice>}
      <form className="flex flex-col gap-4" onSubmit={signUp}>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="name">{tName("label")}</Label>
          <Input
            id="name"
            name="name"
            autoComplete="name"
            required
            maxLength={PROFILE_LIMITS.displayNameMax}
            disabled={busy}
            aria-invalid={status === "noName" || undefined}
            aria-describedby={status === "noName" ? "sign-up-error" : "sign-up-name-hint"}
            placeholder={t("namePlaceholder")}
            className="h-11 text-base md:text-base"
            value={name}
            onChange={(event) => {
              setName(event.target.value);
              if (status === "noName") setStatus("idle");
            }}
          />
          <p id="sign-up-name-hint" className="text-muted-foreground text-base md:text-sm">
            {tName("hint")}
          </p>
        </div>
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
            value={email}
            onChange={(event) => setEmail(event.target.value)}
          />
        </div>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="password">{tAuth("passwordLabel")}</Label>
          <PasswordInput
            id="password"
            name="password"
            autoComplete="new-password"
            required
            disabled={busy}
            aria-invalid={passwordInvalid || undefined}
            aria-describedby={passwordInvalid ? "sign-up-error" : undefined}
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
          {status === "creating" ? t("creating") : t("submit")}
        </Button>
      </form>
      <p className="text-muted-foreground flex items-center gap-3 text-sm">
        <span className="bg-border h-px flex-1" aria-hidden="true" />
        {tSignIn("or")}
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
        {status === "google" ? tSignIn("googleStarting") : tSignIn("google")}
      </Button>
      {(status === "googleFailed" || status === "googleUnavailable") && (
        // Next to the Google button, so it's in view on short phone screens.
        <ErrorNotice>{tSignIn(status)}</ErrorNotice>
      )}
      <p className="text-muted-foreground flex flex-wrap items-center justify-center gap-1 text-sm">
        <span>{t("hasAccount")}</span>
        <Link
          href="/sign-in"
          className="text-foreground focus-visible:ring-ring inline-flex min-h-11 items-center rounded-sm px-1 font-medium underline-offset-4 hover:underline focus-visible:ring-3 focus-visible:outline-none"
        >
          {t("signIn")}
        </Link>
      </p>
    </div>
  );
}
