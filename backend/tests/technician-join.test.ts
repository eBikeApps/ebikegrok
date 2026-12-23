import { describe, expect, test } from "bun:test";
import { sanitizeTechnicianJoin } from "../src/lib/technician-join";

const repairs = {
  front_tire_puncture: "yes",
  rear_tire_puncture: "no",
  tire_tube_replacement: "yes",
  brake_issue: "yes",
  starts_no_drive: "no",
  general_electrical: "yes",
  general_service: "no",
};

function sample() {
  return {
    name: "יוסי לוי",
    phone: "0581112233",
    city: "חולון",
    repairs,
    scooterRepairs: { ...repairs, front_tire_puncture: "no" },
    radius: "כן",
    parts: "אני מסתובב עם חלפים איתי",
    vehicle: "אופנוע",
    patur: "יש עוסק פטור",
    hours: "בוקר, ערב",
    leave: "עד 20 דקות",
    home: "כמה פעמים",
    fit: "yes",
    gaps: "",
    website: "spam",
  };
}

describe("technician questionnaire", () => {
  test("keeps the answers the admin screen shows and drops the honeypot", () => {
    const saved = sanitizeTechnicianJoin(sample());
    expect("error" in saved).toBe(false);
    if ("error" in saved) return;
    expect(saved.answers.name).toBe("יוסי לוי");
    expect(saved.answers.repairs.front_tire_puncture).toBe("yes");
    expect(saved.answers.scooterRepairs.front_tire_puncture).toBe("no");
    expect(saved.answers).not.toHaveProperty("website");
  });

  test("rejects a questionnaire that skipped a repair", () => {
    const body = sample();
    delete (body.repairs as Partial<typeof repairs>).brake_issue;
    expect(sanitizeTechnicianJoin(body)).toEqual({ error: "השאלון לא תקין" });
  });

  test("rejects a radius that is not yes or no", () => {
    expect(sanitizeTechnicianJoin({ ...sample(), radius: "40" })).toEqual({ error: "השאלון לא תקין" });
  });
});
