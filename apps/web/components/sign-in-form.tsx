"use client";

import { isAuthRetryableFetchError } from "@supabase/supabase-js";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { useSearchParams } from "next/navigation";
import { type FormEvent, Suspense, useState } from "react";
import { ErrorNotice } from "@/components/error-notice";
import { Button, buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { getSupabase } from "@/lib/supabase/client";
import { isAuthConfigured } from "@/lib/supabase/env";

type Status =
  | "idle"
  | "sending"
  | "sent"
  | "sendFailed"
  | "rateLimited"
  | "offline"
  | "google"
  | "googleFailed";

const callbackUrl = () => `${window.location.origin}/auth/callback`;

/** Offline in a gym basement is common, so say so instead of blaming the address. */
const isConnectionError = (error: unknown) => !navigator.onLine || isAuthRetryableFetchError(error);

/** Moves focus to a heading that replaces the control the user just pressed. */
const focusOnMount = (element: HTMLElement | null) => element?.focus();

/** The callback sends a failed sign-in back with ?failed=1 (no personal data in the URL). */
function CallbackError() {
  const t = useTranslations("SignIn");
  if (!useSearchParams().has("failed")) return null;
  return <ErrorNotice>{t("callbackFailed")}</ErrorNotice>;
}

/** Magic link or Google sign-in. Signing in for the first time creates the account. */
export function SignInForm() {
  const t = useTranslations("SignIn");
  const tAccount = useTranslations("Account");
  const [email, setEmail] = useState("");
  const [status, setStatus] = useState<Status>("idle");

  if (!isAuthConfigured) {
    return (
      <div className="flex flex-col gap-4">
        <p className="text-muted-foreground text-sm">{tAccount("notConfigured")}</p>
        <Link href="/" className={buttonVariants({ variant: "outline", className: "h-11 w-full" })}>
          {t("backHome")}
        </Link>
      </div>
    );
  }

  async function sendLink(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setStatus("sending");
    try {
      const { error } = await getSupabase().auth.signInWithOtp({
        email: email.trim(),
        options: { emailRedirectTo: callbackUrl() },
      });
      if (!error) return setStatus("sent");
      if (error.status === 429) return setStatus("rateLimited");
      setStatus(isConnectionError(error) ? "offline" : "sendFailed");
    } catch (error) {
      setStatus(isConnectionError(error) ? "offline" : "sendFailed");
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

  if (status === "sent") {
    return (
      <div className="flex flex-col gap-4">
        <h2 ref={focusOnMount} tabIndex={-1} className="text-xl font-semibold outline-none">
          {t("sentTitle")}
        </h2>
        <p className="text-muted-foreground">{t("sentBody", { email: email.trim() })}</p>
        <Button variant="outline" className="h-11 w-full" onClick={() => setStatus("idle")}>
          {t("useAnother")}
        </Button>
      </div>
    );
  }

  const error =
    status === "sendFailed" ||
    status === "rateLimited" ||
    status === "offline" ||
    status === "googleFailed"
      ? t(status)
      : null;
  const emailInvalid = status === "sendFailed";
  const busy = status === "sending" || status === "google";

  return (
    <div className="flex flex-col gap-6">
      {status === "idle" && (
        <Suspense>
          <CallbackError />
        </Suspense>
      )}
      {error && <ErrorNotice id="sign-in-error">{error}</ErrorNotice>}
      <form className="flex flex-col gap-3" onSubmit={sendLink}>
        <Label htmlFor="email">{t("emailLabel")}</Label>
        <Input
          id="email"
          name="email"
          type="email"
          inputMode="email"
          autoComplete="email"
          required
          placeholder={t("emailPlaceholder")}
          className="h-11 text-base md:text-base"
          aria-invalid={emailInvalid || undefined}
          aria-describedby={emailInvalid ? "sign-in-error" : undefined}
          value={email}
          onChange={(event) => setEmail(event.target.value)}
        />
        <Button
          type="submit"
          size="lg"
          className="h-11 w-full"
          focusableWhenDisabled
          disabled={busy}
        >
          {status === "sending" ? t("sending") : t("sendLink")}
        </Button>
      </form>
      <p className="text-muted-foreground flex items-center gap-3 text-sm">
        <span className="bg-border h-px flex-1" aria-hidden="true" />
        {t("or")}
        <span className="bg-border h-px flex-1" aria-hidden="true" />
      </p>
      <Button
        variant="outline"
        size="lg"
        className="h-11 w-full"
        focusableWhenDisabled
        disabled={busy}
        onClick={() => void continueWithGoogle()}
      >
        {status === "google" ? t("googleStarting") : t("google")}
      </Button>
    </div>
  );
}
