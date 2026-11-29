"use client";

import { Check, Copy, Share2, UserPlus } from "lucide-react";
import { useFormatter, useTranslations } from "next-intl";
import { type FormEvent, useState, useSyncExternalStore } from "react";
import { ErrorNotice } from "@/components/error-notice";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { api } from "@/lib/api";
import { inviteUrl } from "@/lib/pending-invite";

type Step =
  | { kind: "closed" }
  | { kind: "form"; status: "idle" | "creating" | "failed" }
  | { kind: "ready"; url: string; clientName: string | null; expiresAt: string };

/** Moves focus to what replaced the control the user just pressed. */
const focusOnMount = (element: HTMLElement | null) => element?.focus();

const noSubscribe = () => () => undefined;

/** Coach creates a single-use invite link (optionally named), then copies or shares it. */
export function InviteClient() {
  const t = useTranslations("Invite");
  const format = useFormatter();
  const [step, setStep] = useState<Step>({ kind: "closed" });
  const [name, setName] = useState("");
  const [copy, setCopy] = useState<"idle" | "copied" | "failed">("idle");
  const canShare = useSyncExternalStore(
    noSubscribe,
    () => typeof navigator.share === "function",
    () => false,
  );

  function close() {
    setStep({ kind: "closed" });
    setName("");
    setCopy("idle");
  }

  async function create(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setStep({ kind: "form", status: "creating" });
    try {
      const clientName = name.trim();
      const res = await api.invites.$post({ json: clientName ? { clientName } : {} });
      if (res.status !== 201) return setStep({ kind: "form", status: "failed" });
      const invite = await res.json();
      setStep({
        kind: "ready",
        url: inviteUrl(invite.token),
        clientName: invite.clientName,
        expiresAt: invite.expiresAt,
      });
    } catch {
      setStep({ kind: "form", status: "failed" });
    }
  }

  async function copyLink(url: string) {
    try {
      await navigator.clipboard.writeText(url);
      setCopy("copied");
    } catch {
      setCopy("failed");
    }
  }

  if (step.kind === "closed") {
    return (
      <Button
        size="lg"
        className="h-11 w-full md:w-auto md:self-start md:px-4"
        onClick={() => setStep({ kind: "form", status: "idle" })}
      >
        <UserPlus aria-hidden="true" />
        {t("start")}
      </Button>
    );
  }

  if (step.kind === "form") {
    const creating = step.status === "creating";
    return (
      <form
        className="bg-surface flex flex-col gap-3 rounded-lg border p-4"
        onSubmit={(event) => void create(event)}
      >
        {step.status === "failed" && <ErrorNotice>{t("createFailed")}</ErrorNotice>}
        <Label htmlFor="invite-name">{t("nameLabel")}</Label>
        <Input
          ref={focusOnMount}
          id="invite-name"
          name="clientName"
          autoComplete="off"
          maxLength={80}
          className="h-11 text-base md:text-base"
          aria-describedby="invite-name-hint"
          value={name}
          onChange={(event) => setName(event.target.value)}
        />
        <p id="invite-name-hint" className="text-muted-foreground text-sm">
          {t("nameHint")}
        </p>
        <div className="flex flex-col gap-3 lg:flex-row">
          <Button
            type="submit"
            size="lg"
            className="h-11 w-full lg:w-auto"
            focusableWhenDisabled
            disabled={creating}
          >
            {creating ? t("creating") : t("create")}
          </Button>
          <Button
            type="button"
            variant="outline"
            className="h-11 w-full lg:w-auto"
            disabled={creating}
            onClick={close}
          >
            {t("cancel")}
          </Button>
        </div>
      </form>
    );
  }

  const { url, clientName, expiresAt } = step;
  return (
    <section
      aria-labelledby="invite-ready"
      className="bg-surface flex flex-col gap-3 rounded-lg border p-4"
    >
      <h2 id="invite-ready" ref={focusOnMount} tabIndex={-1} className="font-medium outline-none">
        {clientName ? t("readyTitleNamed", { name: clientName }) : t("readyTitle")}
      </h2>
      <Label htmlFor="invite-link" className="sr-only">
        {t("linkLabel")}
      </Label>
      <Input
        id="invite-link"
        readOnly
        value={url}
        className="h-11 font-mono text-sm md:text-sm"
        onFocus={(event) => event.target.select()}
      />
      <p className="text-muted-foreground text-sm">
        {t("readyBody", {
          date: format.dateTime(new Date(expiresAt), { dateStyle: "medium" }),
        })}
      </p>
      <div className="flex flex-col gap-3 lg:flex-row lg:flex-wrap">
        <Button size="lg" className="h-11 w-full lg:w-auto" onClick={() => void copyLink(url)}>
          {copy === "copied" ? <Check aria-hidden="true" /> : <Copy aria-hidden="true" />}
          {copy === "copied" ? t("copied") : t("copy")}
        </Button>
        {canShare && (
          <Button
            variant="outline"
            className="h-11 w-full lg:w-auto"
            onClick={() => void navigator.share({ url }).catch(() => undefined)}
          >
            <Share2 aria-hidden="true" />
            {t("share")}
          </Button>
        )}
        <Button variant="outline" className="h-11 w-full lg:w-auto" onClick={close}>
          {t("done")}
        </Button>
      </div>
      <p className="text-sm" aria-live="polite">
        {copy === "failed" ? t("copyFailed") : copy === "copied" ? t("copied") : ""}
      </p>
    </section>
  );
}
