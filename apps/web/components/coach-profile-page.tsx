"use client";

import {
  COACH_PROFILE_LIMITS as L,
  COACHING_FORMATS,
  type CoachingFormat,
  initialsOf,
} from "@formfuel/shared";
import { ArrowLeft, Eye, Pencil, Plus, UserRound, X } from "lucide-react";
import { useTranslations } from "next-intl";
import {
  type FormEvent,
  type ReactNode,
  useCallback,
  useEffect,
  useId,
  useRef,
  useState,
} from "react";
import { PageHeader } from "@/components/app-shell";
import {
  CoachProfileCard,
  TakingClientsBadge,
  useCoachWhere,
} from "@/components/coach-profile-card";
import { DisplayNameForm } from "@/components/display-name-form";
import { ErrorNotice } from "@/components/error-notice";
import { InviteClient } from "@/components/invite-client";
import { useMe } from "@/components/me-provider";
import { ProfileNumbers } from "@/components/profile-card";
import { useMeStats } from "@/components/profile-stats";
import { ProfileLayout } from "@/components/profile-layout";
import { SectionHeading } from "@/components/section-heading";
import { ErrorState, LoadingState } from "@/components/states";
import { useOnline } from "@/components/sync-status";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { api } from "@/lib/api";
import { type CoachProfile, EMPTY_COACH_PROFILE, hasCoachDetails } from "@/lib/coach-profile";

type Section = "intro" | "about" | "specialties" | "how";
/** What takes focus next, after the control the user pressed goes away. */
type FocusTarget = Section | "previewBack" | "seeAsClient" | null;
type Save = (patch: Partial<CoachProfile>) => Promise<boolean>;

/** Moves focus into what just opened. */
const focusOnMount = (element: HTMLElement | null) => element?.focus();

/** Ideas offered when adding specialties; the coach can type their own too. */
const SPECIALTY_IDEAS = [
  "strength",
  "muscle",
  "fatLoss",
  "beginners",
  "powerlifting",
  "mobility",
  "nutrition",
  "older",
] as const;

/** The coach's own Profile, an empty one before the first save, or "failed" when it can't load. */
async function fetchProfile(): Promise<CoachProfile | "failed"> {
  try {
    const res = await api.me["coach-profile"].$get();
    if (!res.ok) return "failed";
    return (await res.json()).profile ?? EMPTY_COACH_PROFILE;
  } catch {
    return "failed";
  }
}

/**
 * The coach's Profile (PRD §4.4): who they are and how they coach, as the people they invite and
 * their clients see it. Edit puts a pencil on each part; See as a client shows the card they see.
 */
export function CoachProfilePage() {
  const t = useTranslations("CoachProfile");
  const { state } = useMe();
  // undefined: loading; "failed": couldn't load.
  const [profile, setProfile] = useState<CoachProfile | "failed" | undefined>(undefined);
  const [editing, setEditing] = useState(false);
  const [preview, setPreview] = useState(false);
  const [open, setOpenSection] = useState<Section | null>(null);
  const [focus, setFocus] = useState<FocusTarget>(null);
  // The latest saved Profile, and the saves waiting their turn. Saves run one at a time, each
  // on top of the one before, so the switch and an editor saved together never undo each other.
  const latest = useRef<CoachProfile | null>(null);
  const queue = useRef<Promise<unknown>>(Promise.resolve());

  const loaded = useCallback((next: CoachProfile | "failed") => {
    latest.current = next === "failed" ? null : next;
    setProfile(next);
  }, []);

  useEffect(() => {
    void fetchProfile().then(loaded);
  }, [loaded]);

  const retry = useCallback(async () => {
    setProfile(undefined);
    loaded(await fetchProfile());
  }, [loaded]);

  const save: Save = useCallback((patch) => {
    const run = queue.current.then(async () => {
      const base = latest.current;
      if (!base) return false;
      try {
        const res = await api.me["coach-profile"].$put({ json: { ...base, ...patch } });
        if (!res.ok) return false;
        const saved = (await res.json()).profile ?? EMPTY_COACH_PROFILE;
        latest.current = saved;
        setProfile(saved);
        return true;
      } catch {
        return false;
      }
    });
    queue.current = run;
    return run;
  }, []);

  /** Opens one part for editing, or closes it and puts focus back on its pencil. */
  const setOpen = useCallback(
    (section: Section | null) => {
      if (section === null && open) setFocus(open);
      setOpenSection(section);
    },
    [open],
  );

  if (state.kind !== "ready") return null;
  const name = state.me.displayName;

  let body: ReactNode;
  if (profile === undefined) body = <LoadingState />;
  else if (profile === "failed") {
    body = (
      <ErrorState
        title={t("loadFailedTitle")}
        description={t("loadFailed")}
        onRetry={() => void retry()}
      />
    );
  } else if (preview) {
    body = (
      <div className="flex max-w-xl flex-col gap-4">
        <p className="text-muted-foreground">{t("previewHint")}</p>
        <CoachProfileCard name={name || t("unnamed")} profile={profile} />
      </div>
    );
  } else {
    const shared = { profile, editing, open, setOpen, save, focus };
    // Turning "Taking new clients" off is a choice too, so it counts as filled in.
    const empty = profile.takingClients && !hasCoachDetails(profile);
    body = (
      <ProfileLayout
        card={
          <IntroCard
            name={name}
            {...shared}
            onPreview={() => {
              setFocus("previewBack");
              setPreview(true);
            }}
          />
        }
      >
        {empty && !editing ? (
          <div className="bg-card flex flex-col items-start gap-3 rounded-2xl border p-5">
            <h2 className="text-lg font-semibold">{t("emptyTitle")}</h2>
            <p className="text-muted-foreground">{t("emptyBody")}</p>
            <Button
              className="h-11"
              onClick={() => {
                setFocus("intro");
                setEditing(true);
              }}
            >
              {t("emptyAction")}
            </Button>
          </div>
        ) : (
          <>
            <AboutSection {...shared} />
            <SpecialtiesSection {...shared} />
            <HowSection {...shared} />
          </>
        )}
        {editing && <p className="text-muted-foreground mx-1 text-sm">{t("editHint")}</p>}
      </ProfileLayout>
    );
  }

  const ready = typeof profile === "object";
  return (
    <>
      {preview ? (
        <div className="flex min-w-0 items-center gap-1">
          <Button
            ref={focus === "previewBack" ? focusOnMount : undefined}
            variant="ghost"
            size="icon"
            className="-ml-2 size-11"
            aria-label={t("previewBack")}
            onClick={() => {
              setFocus("seeAsClient");
              setPreview(false);
            }}
          >
            <ArrowLeft className="size-5" aria-hidden="true" />
          </Button>
          <h1 className="text-2xl font-bold tracking-tight md:text-3xl">{t("previewTitle")}</h1>
        </div>
      ) : (
        <PageHeader
          title={t("title")}
          actions={
            ready && (
              <Button
                variant={editing ? "default" : "secondary"}
                className="h-11 rounded-full px-4"
                onClick={() => {
                  setEditing(!editing);
                  setOpenSection(null);
                  setFocus(null);
                }}
              >
                {editing ? t("done") : t("edit")}
              </Button>
            )
          }
        />
      )}
      {body}
    </>
  );
}

interface SectionProps {
  profile: CoachProfile;
  editing: boolean;
  open: Section | null;
  setOpen: (section: Section | null) => void;
  save: Save;
  focus: FocusTarget;
}

/** A pencil that opens one part of the Profile for editing. */
function EditButton({
  label,
  takeFocus,
  onClick,
}: {
  label: string;
  /** Takes focus when it appears, after its editor closes. */
  takeFocus: boolean;
  onClick: () => void;
}) {
  return (
    <Button
      ref={takeFocus ? focusOnMount : undefined}
      variant="ghost"
      size="icon"
      className="text-primary bg-surface-raised size-10 shrink-0 rounded-full"
      aria-label={label}
      onClick={onClick}
    >
      <Pencil className="size-4" aria-hidden="true" />
    </Button>
  );
}

/** Save and Cancel under an open editor, with the save error when there is one. */
function EditorFoot({
  saving,
  failed,
  onCancel,
}: {
  saving: boolean;
  failed: boolean;
  onCancel: () => void;
}) {
  const t = useTranslations("CoachProfile");
  const online = useOnline();
  return (
    <>
      {failed && <ErrorNotice>{t("saveFailed")}</ErrorNotice>}
      {!online && <p className="text-muted-foreground text-sm">{t("offline")}</p>}
      <div className="flex gap-2 md:justify-end">
        <Button
          type="button"
          variant="outline"
          className="h-11 flex-1 md:flex-none"
          onClick={onCancel}
        >
          {t("cancel")}
        </Button>
        <Button
          type="submit"
          className="h-11 flex-1 md:flex-none md:px-6"
          focusableWhenDisabled
          disabled={saving || !online}
        >
          {saving ? t("saving") : t("save")}
        </Button>
      </div>
    </>
  );
}

/** Runs a save for an editor: closes it on success, shows the error otherwise. */
function useEditorSave(save: Save, close: () => void) {
  const [step, setStep] = useState<"idle" | "saving" | "failed">("idle");
  const submit = async (event: FormEvent, patch: Partial<CoachProfile>) => {
    event.preventDefault();
    setStep("saving");
    if (await save(patch)) {
      setStep("idle");
      close();
    } else setStep("failed");
  };
  return { saving: step === "saving", failed: step === "failed", submit };
}

/** A card with a quiet heading and, while editing, a pencil. */
function SectionCard({
  id,
  title,
  action,
  children,
}: {
  id: string;
  title: string;
  action?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section aria-labelledby={id} className="flex flex-col gap-2.5">
      <div className="flex min-h-10 items-center justify-between gap-2">
        <SectionHeading id={id}>{title}</SectionHeading>
        {action}
      </div>
      <div className="bg-card flex flex-col gap-3 rounded-2xl border p-4 md:p-5">{children}</div>
    </section>
  );
}

function IntroCard({
  name,
  profile,
  editing,
  open,
  setOpen,
  save,
  focus,
  onPreview,
}: SectionProps & { name: string; onPreview: () => void }) {
  const t = useTranslations("CoachProfile");
  const online = useOnline();
  const where = useCoachWhere(profile);
  const stats = useMeStats();
  const [nameOpen, setNameOpen] = useState(false);
  // After the name form closes, its pencil takes focus back.
  const [nameClosed, setNameClosed] = useState(false);
  const setNaming = (next: boolean) => {
    setNameOpen(next);
    setNameClosed(!next);
  };
  // The name form closes with edit mode.
  const naming = nameOpen && editing;
  const [toggle, setToggle] = useState<"idle" | "saving" | "failed">("idle");
  const named = name.trim() !== "";

  async function setTaking(next: boolean) {
    setToggle("saving");
    setToggle((await save({ takingClients: next })) ? "idle" : "failed");
  }

  return (
    <section
      aria-labelledby="coach-name"
      className="bg-card relative isolate flex flex-col items-center gap-3 overflow-hidden rounded-2xl border px-5 pt-6 pb-5 text-center"
    >
      <div
        aria-hidden="true"
        className="from-primary/20 absolute -top-24 -right-20 -z-10 size-72 rounded-full bg-radial to-transparent to-70%"
      />
      <div
        aria-hidden="true"
        className="bg-surface-raised text-primary ring-primary ring-offset-card flex size-22 items-center justify-center rounded-full text-3xl font-bold ring-2 ring-offset-2"
      >
        {initialsOf(name) || <UserRound className="size-9" />}
      </div>

      {naming || !named ? (
        <div className="flex w-full max-w-sm flex-col gap-3 text-left">
          <h2 id="coach-name" className="sr-only">
            {name || t("unnamed")}
          </h2>
          <DisplayNameForm
            initial={name}
            showHint={!named}
            onSaved={() => setNaming(false)}
            {...(named && { onCancel: () => setNaming(false) })}
          />
        </div>
      ) : (
        <div className={editing ? "flex items-center gap-1 pl-11" : "flex items-center"}>
          <h2 id="coach-name" className="text-2xl font-semibold wrap-anywhere">
            {name}
          </h2>
          {editing && (
            <EditButton
              label={t("editName")}
              takeFocus={nameClosed}
              onClick={() => setNaming(true)}
            />
          )}
        </div>
      )}

      {open === "intro" ? (
        <IntroEditor profile={profile} save={save} close={() => setOpen(null)} />
      ) : (
        <div className="flex flex-col items-center gap-1">
          {profile.headline && <p className="wrap-anywhere">{profile.headline}</p>}
          {where && <p className="text-muted-foreground text-sm wrap-anywhere">{where}</p>}
          {editing && !profile.headline && !where && (
            <p className="text-muted-foreground text-sm">{t("introEmpty")}</p>
          )}
          {editing && (
            <Button
              ref={focus === "intro" ? focusOnMount : undefined}
              variant="ghost"
              className="text-primary h-10"
              onClick={() => setOpen("intro")}
            >
              <Pencil className="size-4" aria-hidden="true" />
              {t("editIntro")}
            </Button>
          )}
        </div>
      )}

      {editing ? (
        <div className="bg-surface-raised flex min-h-12 w-full items-center justify-between gap-3 rounded-xl px-4 text-left">
          <Label htmlFor="taking-clients" className="text-base font-normal">
            {t("taking")}
          </Label>
          <Switch
            id="taking-clients"
            checked={profile.takingClients}
            disabled={toggle === "saving" || !online}
            onCheckedChange={(next) => void setTaking(next)}
          />
        </div>
      ) : (
        <TakingClientsBadge taking={profile.takingClients} />
      )}
      {editing && !online && <p className="text-muted-foreground text-sm">{t("offline")}</p>}
      {toggle === "failed" && <ErrorNotice>{t("saveFailed")}</ErrorNotice>}

      {!editing && (
        <div className="flex w-full flex-col gap-2 lg:flex-row">
          <InviteClient className="h-11 w-full lg:w-auto lg:flex-1" />
          <Button
            ref={focus === "seeAsClient" ? focusOnMount : undefined}
            variant="outline"
            className="h-11 w-full lg:w-auto lg:flex-1"
            onClick={onPreview}
          >
            <Eye className="size-4" aria-hidden="true" />
            {t("seeAsClient")}
          </Button>
        </div>
      )}
      {/* The coach's own numbers, as on their old Settings card; clients never see them. */}
      {!editing && (
        <div className="-mx-5 -mt-3 -mb-5 self-stretch">
          <ProfileNumbers view="coach" stats={stats} />
        </div>
      )}
    </section>
  );
}

function IntroEditor({
  profile,
  save,
  close,
}: {
  profile: CoachProfile;
  save: Save;
  close: () => void;
}) {
  const t = useTranslations("CoachProfile");
  const id = useId();
  const [headline, setHeadline] = useState(profile.headline ?? "");
  const [location, setLocation] = useState(profile.location ?? "");
  const [format, setFormat] = useState<CoachingFormat | null>(profile.format);
  const { saving, failed, submit } = useEditorSave(save, close);

  return (
    <form
      className="flex w-full flex-col gap-4 text-left"
      onSubmit={(event) => void submit(event, { headline, location, format })}
    >
      <div className="flex flex-col gap-1.5">
        <Label htmlFor={`${id}-headline`}>{t("headline")}</Label>
        <Input
          ref={focusOnMount}
          id={`${id}-headline`}
          value={headline}
          maxLength={L.headlineMax}
          placeholder={t("headlinePlaceholder")}
          onChange={(event) => setHeadline(event.target.value)}
          className="h-11"
        />
      </div>
      <div className="flex flex-col gap-1.5">
        <Label htmlFor={`${id}-location`}>{t("location")}</Label>
        <Input
          id={`${id}-location`}
          value={location}
          maxLength={L.locationMax}
          placeholder={t("locationPlaceholder")}
          onChange={(event) => setLocation(event.target.value)}
          className="h-11"
        />
      </div>
      <div className="flex flex-col gap-1.5">
        <span id={`${id}-format`} className="text-sm font-medium">
          {t("format")}
        </span>
        <ToggleGroup
          aria-labelledby={`${id}-format`}
          value={format ? [format] : []}
          onValueChange={(value) => setFormat((value[0] as CoachingFormat | undefined) ?? null)}
          className="bg-background grid h-12 w-full grid-cols-3 gap-1 rounded-full border p-1"
        >
          {COACHING_FORMATS.map((option) => (
            <ToggleGroupItem
              key={option}
              value={option}
              className="text-muted-foreground aria-pressed:bg-primary aria-pressed:text-primary-foreground hover:text-foreground h-full rounded-full text-sm font-semibold"
            >
              {t("formatOption", { format: option })}
            </ToggleGroupItem>
          ))}
        </ToggleGroup>
      </div>
      <EditorFoot saving={saving} failed={failed} onCancel={close} />
    </form>
  );
}

function AboutSection({ profile, editing, open, setOpen, save, focus }: SectionProps) {
  const t = useTranslations("CoachProfile");
  const id = useId();
  const [bio, setBio] = useState("");
  const close = () => setOpen(null);
  const { saving, failed, submit } = useEditorSave(save, close);
  if (!editing && !profile.bio) return null;

  return (
    <SectionCard
      id={`${id}-heading`}
      title={t("about")}
      action={
        editing &&
        open !== "about" && (
          <EditButton
            label={t("editAbout")}
            takeFocus={focus === "about"}
            onClick={() => {
              setBio(profile.bio ?? "");
              setOpen("about");
            }}
          />
        )
      }
    >
      {open === "about" ? (
        <form className="flex flex-col gap-3" onSubmit={(event) => void submit(event, { bio })}>
          <Label htmlFor={`${id}-bio`} className="sr-only">
            {t("about")}
          </Label>
          <Textarea
            ref={focusOnMount}
            id={`${id}-bio`}
            value={bio}
            maxLength={L.bioMax}
            rows={5}
            placeholder={t("bioPlaceholder")}
            onChange={(event) => setBio(event.target.value)}
            className="min-h-32"
          />
          <p className="text-muted-foreground text-right text-sm tabular-nums">
            {t("count", { count: bio.length, max: L.bioMax })}
          </p>
          <EditorFoot saving={saving} failed={failed} onCancel={close} />
        </form>
      ) : profile.bio ? (
        <p className="leading-relaxed whitespace-pre-line">{profile.bio}</p>
      ) : (
        <p className="text-muted-foreground">{t("aboutEmpty")}</p>
      )}
    </SectionCard>
  );
}

function SpecialtiesSection({ profile, editing, open, setOpen, save, focus }: SectionProps) {
  const t = useTranslations("CoachProfile");
  const id = useId();
  const [list, setList] = useState<string[]>([]);
  const [draft, setDraft] = useState("");
  const close = () => setOpen(null);
  const { saving, failed, submit } = useEditorSave(save, close);
  if (!editing && profile.specialties.length === 0) return null;

  const full = list.length >= L.specialtiesMax;
  const has = (item: string) =>
    list.some((other) => other.toLocaleLowerCase() === item.toLocaleLowerCase());
  const add = (item: string) => {
    const clean = item.trim().slice(0, L.specialtyMax);
    if (clean && !has(clean) && !full) setList([...list, clean]);
    setDraft("");
  };
  const ideas = SPECIALTY_IDEAS.map((key) => t(`idea.${key}`)).filter((idea) => !has(idea));

  return (
    <SectionCard
      id={`${id}-heading`}
      title={t("specialties")}
      action={
        editing &&
        open !== "specialties" && (
          <EditButton
            label={t("editSpecialties")}
            takeFocus={focus === "specialties"}
            onClick={() => {
              setList(profile.specialties);
              setDraft("");
              setOpen("specialties");
            }}
          />
        )
      }
    >
      {open === "specialties" ? (
        <form
          className="flex flex-col gap-4"
          onSubmit={(event) => {
            // A typed specialty not yet added is kept too.
            const pending = draft.trim();
            const specialties = pending && !has(pending) && !full ? [...list, pending] : list;
            void submit(event, { specialties });
          }}
        >
          {list.length > 0 && (
            <ul className="flex flex-wrap gap-2">
              {list.map((item) => (
                <li
                  key={item}
                  className="bg-primary/12 text-primary flex h-9 items-center gap-1 rounded-full pr-1 pl-3 text-sm font-medium"
                >
                  {item}
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    className="text-primary size-8 rounded-full"
                    aria-label={t("remove", { item })}
                    onClick={() => setList(list.filter((other) => other !== item))}
                  >
                    <X className="size-4" aria-hidden="true" />
                  </Button>
                </li>
              ))}
            </ul>
          )}
          <div className="flex flex-col gap-1.5">
            <Label htmlFor={`${id}-add`}>{t("addSpecialty")}</Label>
            <div className="flex gap-2">
              <Input
                ref={focusOnMount}
                id={`${id}-add`}
                value={draft}
                maxLength={L.specialtyMax}
                disabled={full}
                placeholder={t("specialtyPlaceholder")}
                onChange={(event) => setDraft(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === "Enter") {
                    event.preventDefault();
                    add(draft);
                  }
                }}
                className="h-11"
              />
              <Button
                type="button"
                variant="outline"
                size="icon"
                className="size-11 shrink-0"
                aria-label={t("add")}
                disabled={full || !draft.trim()}
                onClick={() => add(draft)}
              >
                <Plus className="size-5" aria-hidden="true" />
              </Button>
            </div>
            {full && <p className="text-muted-foreground text-sm">{t("specialtiesFull")}</p>}
          </div>
          {!full && ideas.length > 0 && (
            <div className="flex flex-col gap-2">
              <p className="text-muted-foreground text-sm">{t("ideas")}</p>
              <div className="flex flex-wrap gap-2">
                {ideas.map((idea) => (
                  <Button
                    key={idea}
                    type="button"
                    variant="outline"
                    className="h-9 rounded-full px-3 text-sm"
                    onClick={() => add(idea)}
                  >
                    <Plus className="size-3.5" aria-hidden="true" />
                    {idea}
                  </Button>
                ))}
              </div>
            </div>
          )}
          <EditorFoot saving={saving} failed={failed} onCancel={close} />
        </form>
      ) : profile.specialties.length > 0 ? (
        <ul className="flex flex-wrap gap-2">
          {profile.specialties.map((item) => (
            <li
              key={item}
              className="bg-primary/12 text-primary flex h-8 items-center rounded-full px-3 text-sm font-medium"
            >
              {item}
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-muted-foreground">{t("specialtiesEmpty")}</p>
      )}
    </SectionCard>
  );
}

function HowSection({ profile, editing, open, setOpen, save, focus }: SectionProps) {
  const t = useTranslations("CoachProfile");
  const id = useId();
  const [years, setYears] = useState("");
  const [checkIns, setCheckIns] = useState("");
  const [languages, setLanguages] = useState("");
  const [certifications, setCertifications] = useState("");
  const close = () => setOpen(null);
  const { saving, failed, submit } = useEditorSave(save, close);

  const rows = [
    {
      key: "experience",
      label: t("experience"),
      value:
        profile.experienceYears === null ? null : t("years", { years: profile.experienceYears }),
    },
    { key: "checkIns", label: t("checkIns"), value: profile.checkIns },
    { key: "languages", label: t("languages"), value: profile.languages },
    { key: "certifications", label: t("certifications"), value: profile.certifications },
  ];
  const filled = rows.filter((row) => row.value !== null);
  if (!editing && filled.length === 0) return null;

  const yearsNumber = years.trim() === "" ? null : Number(years);
  const yearsValid =
    yearsNumber === null ||
    (Number.isInteger(yearsNumber) && yearsNumber >= 0 && yearsNumber <= L.experienceYearsMax);

  const fields = [
    {
      key: "checkIns",
      value: checkIns,
      set: setCheckIns,
      max: L.checkInsMax,
      placeholder: t("checkInsPlaceholder"),
    },
    {
      key: "languages",
      value: languages,
      set: setLanguages,
      max: L.languagesMax,
      placeholder: t("languagesPlaceholder"),
    },
    {
      key: "certifications",
      value: certifications,
      set: setCertifications,
      max: L.certificationsMax,
      placeholder: t("certificationsPlaceholder"),
    },
  ] as const;

  return (
    <SectionCard
      id={`${id}-heading`}
      title={t("how")}
      action={
        editing &&
        open !== "how" && (
          <EditButton
            label={t("editHow")}
            takeFocus={focus === "how"}
            onClick={() => {
              setYears(profile.experienceYears === null ? "" : String(profile.experienceYears));
              setCheckIns(profile.checkIns ?? "");
              setLanguages(profile.languages ?? "");
              setCertifications(profile.certifications ?? "");
              setOpen("how");
            }}
          />
        )
      }
    >
      {open === "how" ? (
        <form
          className="flex flex-col gap-4"
          onSubmit={(event) => {
            if (!yearsValid) return event.preventDefault();
            void submit(event, {
              experienceYears: yearsNumber,
              checkIns,
              languages,
              certifications,
            });
          }}
        >
          <div className="flex flex-col gap-1.5">
            <Label htmlFor={`${id}-years`}>{t("experienceYears")}</Label>
            <Input
              ref={focusOnMount}
              id={`${id}-years`}
              inputMode="numeric"
              value={years}
              aria-invalid={!yearsValid}
              aria-describedby={yearsValid ? undefined : `${id}-years-error`}
              onChange={(event) => setYears(event.target.value.replace(/\D/g, "").slice(0, 2))}
              className="h-11 w-28"
            />
            {!yearsValid && (
              <p id={`${id}-years-error`} className="text-destructive text-sm">
                {t("yearsInvalid", { max: L.experienceYearsMax })}
              </p>
            )}
          </div>
          {fields.map((field) => (
            <div key={field.key} className="flex flex-col gap-1.5">
              <Label htmlFor={`${id}-${field.key}`}>{t(field.key)}</Label>
              <Input
                id={`${id}-${field.key}`}
                value={field.value}
                maxLength={field.max}
                placeholder={field.placeholder}
                onChange={(event) => field.set(event.target.value)}
                className="h-11"
              />
            </div>
          ))}
          <EditorFoot saving={saving} failed={failed} onCancel={close} />
        </form>
      ) : filled.length > 0 ? (
        <dl className="flex flex-col">
          {filled.map((row) => (
            <div
              key={row.key}
              className="flex justify-between gap-4 border-b py-3 first:pt-0 last:border-b-0 last:pb-0"
            >
              <dt className="text-muted-foreground">{row.label}</dt>
              <dd className="text-right wrap-anywhere">{row.value}</dd>
            </div>
          ))}
        </dl>
      ) : (
        <p className="text-muted-foreground">{t("howEmpty")}</p>
      )}
    </SectionCard>
  );
}
