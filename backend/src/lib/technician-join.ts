import { prisma } from "../prisma";
import { REPAIR_CATEGORY_KEYS, type RepairCategoryKey } from "./repair-pricing";

export type JoinRepairMap = Record<RepairCategoryKey, "yes" | "no">;

export type TechnicianJoinAnswers = {
  name: string;
  phone: string;
  city: string;
  fit: "yes" | "no";
  gaps: string;
  radius: string;
  parts: string;
  vehicle: string;
  patur: string;
  hours: string;
  leave: string;
  home: string;
  repairs: JoinRepairMap;
  scooterRepairs: JoinRepairMap;
};

export type StoredTechnicianJoin = TechnicianJoinAnswers & { submittedAt: string };

let tableReady: Promise<void> | null = null;

export function ensureTechnicianJoinTable(): Promise<void> {
  if (!tableReady) {
    tableReady = prisma
      .$executeRawUnsafe(
        `CREATE TABLE IF NOT EXISTS "TechnicianJoin" (
          "userId" TEXT PRIMARY KEY,
          "answers" TEXT NOT NULL,
          "submittedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
        )`
      )
      .then(() => undefined)
      .catch((error: unknown) => {
        tableReady = null;
        throw error;
      });
  }
  return tableReady;
}

function clip(value: unknown, max: number): string | null {
  if (typeof value !== "string") return null;
  const text = value.trim();
  if (!text || text.length > max) return null;
  return text;
}

function repairMap(value: unknown): JoinRepairMap | null {
  if (!value || typeof value !== "object") return null;
  const source = value as Record<string, unknown>;
  const next = {} as JoinRepairMap;
  for (const key of REPAIR_CATEGORY_KEYS) {
    const answer = source[key];
    if (answer !== "yes" && answer !== "no") return null;
    next[key] = answer;
  }
  return next;
}

/** Keep the questionnaire fields the admin screen shows. Drop everything else. */
export function sanitizeTechnicianJoin(
  input: unknown
): { answers: TechnicianJoinAnswers } | { error: string } {
  if (!input || typeof input !== "object") return { error: "השאלון לא תקין" };
  const body = input as Record<string, unknown>;
  const name = clip(body.name, 80);
  const phone = clip(body.phone, 20);
  const city = clip(body.city, 80);
  const repairs = repairMap(body.repairs);
  const scooterRepairs = repairMap(body.scooterRepairs);
  const radius = body.radius === "כן" || body.radius === "לא" ? body.radius : null;
  const parts = clip(body.parts, 160);
  const vehicle = clip(body.vehicle, 80);
  const patur = clip(body.patur, 40);
  const hours = clip(body.hours, 80);
  const leave = clip(body.leave, 40);
  const home = clip(body.home, 40);
  const fit = body.fit === "yes" || body.fit === "no" ? body.fit : null;
  const gaps = typeof body.gaps === "string" ? body.gaps.trim().slice(0, 500) : null;
  if (
    !name ||
    !phone ||
    !city ||
    !repairs ||
    !scooterRepairs ||
    !radius ||
    !parts ||
    !vehicle ||
    !patur ||
    !hours ||
    !leave ||
    !home ||
    !fit ||
    gaps == null
  ) {
    return { error: "השאלון לא תקין" };
  }
  return {
    answers: {
      name,
      phone,
      city,
      fit,
      gaps,
      radius,
      parts,
      vehicle,
      patur,
      hours,
      leave,
      home,
      repairs,
      scooterRepairs,
    },
  };
}

function fromRow(answers: string, submittedAt: Date | string): StoredTechnicianJoin | null {
  let parsed: unknown;
  try {
    parsed = JSON.parse(answers);
  } catch {
    return null;
  }
  const cleaned = sanitizeTechnicianJoin(parsed);
  if ("error" in cleaned) return null;
  const when = submittedAt instanceof Date ? submittedAt.toISOString() : String(submittedAt);
  return { ...cleaned.answers, submittedAt: when };
}

export async function saveTechnicianJoin(userId: string, answers: TechnicianJoinAnswers): Promise<void> {
  await ensureTechnicianJoinTable();
  const payload = JSON.stringify(answers);
  await prisma.$executeRaw`
    INSERT INTO "TechnicianJoin" ("userId", "answers", "submittedAt")
    VALUES (${userId}, ${payload}, NOW())
    ON CONFLICT ("userId")
    DO UPDATE SET "answers" = EXCLUDED."answers", "submittedAt" = NOW()
  `;
}

export async function readAllTechnicianJoins(): Promise<Map<string, StoredTechnicianJoin>> {
  try {
    await ensureTechnicianJoinTable();
    const rows = await prisma.$queryRaw<Array<{ userId: string; answers: string; submittedAt: Date }>>`
      SELECT "userId", "answers", "submittedAt" FROM "TechnicianJoin"
    `;
    const map = new Map<string, StoredTechnicianJoin>();
    for (const row of rows) {
      const parsed = fromRow(row.answers, row.submittedAt);
      if (parsed) map.set(row.userId, parsed);
    }
    return map;
  } catch (error) {
    console.error("[join] read failed:", error);
    return new Map();
  }
}
