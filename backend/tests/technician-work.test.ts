import { describe, expect, test } from "bun:test";
import { coversJob, normalizeApprovedCategories } from "../src/lib/technician-work";

describe("technician work approval", () => {
  test("a puncture-only technician covers a puncture and not brakes", () => {
    const approved = ["front_tire_puncture", "rear_tire_puncture"];
    expect(coversJob(approved, "front_tire_puncture")).toBe(true);
    expect(coversJob(approved, "rear_tire_puncture")).toBe(true);
    expect(coversJob(approved, "brake_issue")).toBe(false);
  });

  test("a combined job needs every category approved", () => {
    expect(coversJob(["front_tire_puncture"], "front_tire_puncture, brake_issue")).toBe(false);
    expect(
      coversJob(["front_tire_puncture", "brake_issue"], "front_tire_puncture, brake_issue")
    ).toBe(true);
  });

  test("no approval covers nothing, including a blank category", () => {
    expect(coversJob([], "front_tire_puncture")).toBe(false);
    expect(coversJob(["front_tire_puncture"], "")).toBe(false);
    expect(coversJob(["front_tire_puncture"], null)).toBe(false);
  });

  test("admin input keeps known keys in catalog order and rejects unknown work", () => {
    const saved = normalizeApprovedCategories(["general_service", "front_tire_puncture", "front_tire_puncture"]);
    expect(saved).toEqual({ categories: ["front_tire_puncture", "general_service"] });
    expect(normalizeApprovedCategories(["wheel"])).toEqual({ error: "סוג עבודה לא מוכר" });
    expect(normalizeApprovedCategories("front_tire_puncture")).toEqual({ error: "רשימת עבודות לא תקינה" });
    expect(normalizeApprovedCategories([])).toEqual({ categories: [] });
  });
});