/**
 * `pnpm db:seed`: the global exercise library (PRD §7). Add `SEED_DEMO=1` for a demo coach,
 * client and plan for local testing.
 *
 * Safe to run any number of times: every row has a fixed id and is upserted, so a second run
 * updates rows in place instead of adding duplicates.
 */
import { existsSync } from "node:fs";
import {
  isEquipment,
  isExerciseCategory,
  isLibraryClip,
  isMuscle,
  parseExerciseVideo,
} from "@formfuel/shared";
import { getDb } from "../src/index";
import { DEMO_CLIENT, DEMO_COACH, DEMO_PLAN } from "./seed/demo";
import { exerciseCategoryOf, EXERCISES } from "./seed/exercises";
import { exerciseIdFor } from "./seed/ids";
import { exerciseImagePath } from "./seed/images";

const envFile = process.env.PRISMA_ENV_FILE;
if (envFile) {
  const candidates = [
    new URL(`../${envFile}`, import.meta.url),
    new URL(`../../../${envFile}`, import.meta.url),
  ];
  const found = candidates.find((url) => existsSync(url));
  if (!found) {
    throw new Error(`Missing ${envFile} (checked packages/db/${envFile} and ${envFile}).`);
  }
  process.loadEnvFile(found);
} else {
  try {
    process.loadEnvFile(new URL("../.env", import.meta.url));
  } catch {
    // No local .env (CI): variables come from the environment.
  }
}

if (process.env.SEED_DEMO === "1" && envFile?.includes("production")) {
  throw new Error("Refusing to seed demo data when PRISMA_ENV_FILE targets production.");
}

// `.env.production` may only set DIRECT_URL (used by migrate:prod); seeding can use it too.
if (!process.env.DATABASE_URL && process.env.DIRECT_URL) {
  process.env.DATABASE_URL = process.env.DIRECT_URL;
}

/** A fixed UUIDv7-shaped id for demo rows: `group` keeps them apart from library rows. */
function fixedId(group: number, n: number): string {
  const g = group.toString(16).padStart(2, "0");
  return `0193a8f0-${g}00-7000-8000-${n.toString(16).padStart(12, "0")}`;
}

const DEMO_GROUP = 0x0d;
const exerciseIds = new Map(EXERCISES.map((e) => [e.slug, exerciseIdFor(e.slug)]));

function exerciseId(slug: string): string {
  const id = exerciseIds.get(slug);
  if (!id) throw new Error(`Unknown exercise slug: ${slug}`);
  return id;
}

function validate(): void {
  const slugs = new Set<string>();
  for (const e of EXERCISES) {
    if (slugs.has(e.slug)) throw new Error(`Duplicate slug: ${e.slug}`);
    slugs.add(e.slug);
    if (e.primary.length === 0) throw new Error(`${e.slug} has no primary muscle`);
    if (e.cues.length === 0) throw new Error(`${e.slug} has no cue`);
    for (const m of [...e.primary, ...e.secondary]) {
      if (!isMuscle(m)) throw new Error(`${e.slug}: unknown muscle ${m}`);
    }
    if (!isEquipment(e.equipment)) throw new Error(`${e.slug}: unknown equipment ${e.equipment}`);
    const category = exerciseCategoryOf(e);
    if (!isExerciseCategory(category)) {
      throw new Error(`${e.slug}: unknown category ${category}`);
    }
    if (e.video !== undefined && !parseExerciseVideo(e.video)) {
      throw new Error(`${e.slug}: video is not a YouTube, Vimeo or https video file link`);
    }
    if (e.animation !== undefined && !isLibraryClip(e.animation)) {
      throw new Error(`${e.slug}: animation is not a library clip file name`);
    }
  }
}

const db = getDb();

async function seedExercises(): Promise<void> {
  for (const e of EXERCISES) {
    const data = {
      name: e.name,
      primaryMuscles: e.primary,
      secondaryMuscles: e.secondary,
      equipment: e.equipment,
      category: exerciseCategoryOf(e),
      imagePath: exerciseImagePath(e.slug),
      videoUrl: e.video ?? null,
      animationClip: e.animation ?? null,
      defaultCues: e.cues,
      ownerCoachId: null,
    };
    await db.exercise.upsert({
      where: { id: exerciseId(e.slug) },
      create: { id: exerciseId(e.slug), ...data },
      update: data,
    });
  }
  console.info(`Seeded ${EXERCISES.length} exercises.`);
}

async function seedDemo(): Promise<void> {
  const coachId = fixedId(DEMO_GROUP, 0xc1);
  const clientId = fixedId(DEMO_GROUP, 0xc2);
  const planId = fixedId(DEMO_GROUP, 0x100);

  await db.$transaction(
    async (tx) => {
      for (const [id, name, isCoach] of [
        [coachId, DEMO_COACH.name, true],
        [clientId, DEMO_CLIENT.name, false],
      ] as const) {
        await tx.user.upsert({
          where: { id },
          create: { id, displayName: name, isCoach },
          update: { displayName: name, isCoach },
        });
      }

      const linkId = fixedId(DEMO_GROUP, 0x10);
      await tx.coachClient.upsert({
        where: { id: linkId },
        create: { id: linkId, coachId, clientId, status: "active" },
        update: { coachId, clientId, status: "active", endedAt: null },
      });

      const plan = {
        ownerId: coachId,
        title: DEMO_PLAN.title,
        description: DEMO_PLAN.description,
        weeklyTarget: DEMO_PLAN.weeklyTarget,
      };
      await tx.plan.upsert({
        where: { id: planId },
        create: { id: planId, ...plan },
        update: plan,
      });

      for (const [d, day] of DEMO_PLAN.days.entries()) {
        const dayId = fixedId(DEMO_GROUP, 0x200 + d);
        const dayData = { planId, position: d, title: day.title, description: day.description };
        await tx.planDay.upsert({
          where: { id: dayId },
          create: { id: dayId, ...dayData },
          update: dayData,
        });

        for (const [x, ex] of day.exercises.entries()) {
          const peId = fixedId(DEMO_GROUP, 0x1000 + d * 0x100 + x);
          const peData = {
            planDayId: dayId,
            position: x,
            exerciseId: exerciseId(ex.slug),
            restSeconds: ex.restSeconds,
          };
          await tx.planExercise.upsert({
            where: { id: peId },
            create: { id: peId, ...peData },
            update: peData,
          });

          for (const [s, set] of ex.sets.entries()) {
            const setId = fixedId(DEMO_GROUP, 0x10000 + d * 0x1000 + x * 0x10 + s);
            const setData = {
              planExerciseId: peId,
              position: s,
              setType: set.type,
              repMin: set.reps[0],
              repMax: set.reps[1],
              targetRir: set.rir ?? null,
            };
            await tx.planSet.upsert({
              where: { id: setId },
              create: { id: setId, ...setData },
              update: setData,
            });
          }
        }
      }

      const assignmentId = fixedId(DEMO_GROUP, 0x20);
      await tx.assignment.upsert({
        where: { id: assignmentId },
        create: { id: assignmentId, planId, clientId },
        update: { planId, clientId, endedAt: null },
      });
    },
    { timeout: 30_000 },
  );
  console.info(`Seeded the demo coach (${coachId}), client (${clientId}) and plan.`);
}

validate();
try {
  await seedExercises();
  if (process.env.SEED_DEMO === "1") await seedDemo();
} finally {
  await db.$disconnect();
}
