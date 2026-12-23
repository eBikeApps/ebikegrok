import { prisma } from "../prisma";
import {
  isRepairCategoryKey,
  parseCategoryList,
  REPAIR_CATEGORY_KEYS,
  type RepairCategoryKey,
} from "./repair-pricing";

let tableReady: Promise<void> | null = null;

export function ensureTechnicianWorkTable(): Promise<void> {
  if (!tableReady) {
    tableReady = prisma
      .$executeRawUnsafe(
        `CREATE TABLE IF NOT EXISTS "TechnicianWork" (
          "technicianId" TEXT NOT NULL,
          "category" TEXT NOT NULL,
          PRIMARY KEY ("technicianId", "category")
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

/** Keep only known repair keys, in the app's fixed order. */
export function normalizeApprovedCategories(
  input: unknown
): { categories: RepairCategoryKey[] } | { error: string } {
  if (!Array.isArray(input)) return { error: "רשימת עבודות לא תקינה" };
  const picked = new Set<RepairCategoryKey>();
  for (const item of input) {
    if (typeof item !== "string" || !isRepairCategoryKey(item)) {
      return { error: "סוג עבודה לא מוכר" };
    }
    picked.add(item);
  }
  return { categories: REPAIR_CATEGORY_KEYS.filter((key) => picked.has(key)) };
}

export function coversJob(
  approved: readonly string[],
  category: string | null | undefined
): boolean {
  const needed = parseCategoryList({ category: category ?? "" });
  if (needed.length === 0) return false;
  const allowed = new Set(approved);
  return needed.every((key) => allowed.has(key));
}

function asKeys(rows: Array<{ category: string }>): RepairCategoryKey[] {
  const picked = new Set<RepairCategoryKey>();
  for (const row of rows) {
    if (isRepairCategoryKey(row.category)) picked.add(row.category);
  }
  return REPAIR_CATEGORY_KEYS.filter((key) => picked.has(key));
}

export async function approvedCategoriesFor(
  technicianId: string
): Promise<RepairCategoryKey[]> {
  await ensureTechnicianWorkTable();
  const rows = await prisma.$queryRaw<Array<{ category: string }>>`
    SELECT category FROM "TechnicianWork" WHERE "technicianId" = ${technicianId}
  `;
  return asKeys(rows);
}

export async function loadAllTechnicianWork(): Promise<Map<string, RepairCategoryKey[]>> {
  await ensureTechnicianWorkTable();
  const rows = await prisma.$queryRaw<Array<{ technicianId: string; category: string }>>`
    SELECT "technicianId", category FROM "TechnicianWork"
  `;
  const grouped = new Map<string, Array<{ category: string }>>();
  for (const row of rows) {
    const list = grouped.get(row.technicianId) ?? [];
    list.push(row);
    grouped.set(row.technicianId, list);
  }
  const result = new Map<string, RepairCategoryKey[]>();
  for (const [id, list] of grouped) result.set(id, asKeys(list));
  return result;
}

export async function replaceTechnicianWork(
  technicianId: string,
  categories: readonly RepairCategoryKey[]
): Promise<RepairCategoryKey[]> {
  const next = REPAIR_CATEGORY_KEYS.filter((key) => categories.includes(key));
  await ensureTechnicianWorkTable();
  await prisma.$transaction(async (tx) => {
    await tx.$executeRaw`
      DELETE FROM "TechnicianWork" WHERE "technicianId" = ${technicianId}
    `;
    for (const category of next) {
      await tx.$executeRaw`
        INSERT INTO "TechnicianWork" ("technicianId", category)
        VALUES (${technicianId}, ${category})
        ON CONFLICT ("technicianId", category) DO NOTHING
      `;
    }
  });
  return next;
}
