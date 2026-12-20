import { describe, expect, test } from "bun:test";
import { Hono } from "hono";
import { env } from "../src/env";
import { allowSupportMessage, readSupportReply, supportSystemPrompt, trimSupportMessages } from "../src/lib/support-bot";
import { supportChatRouter } from "../src/routes/support-chat";

describe("support bot", () => {
  test("the prompt states the live rules and does not promise jobs", () => {
    const prompt = supportSystemPrompt("technician");
    expect(prompt).toContain("15 km");
    expect(prompt).toContain("20%");
    expect(prompt).toContain("80%");
    expect(prompt).toContain("+972-58-585-8586");
    expect(prompt).toContain("פנצ'ר בגלגל קדמי");
    expect(prompt).toContain("250 ILS");
    expect(prompt.toLowerCase()).not.toContain("plenty of jobs");
    expect(prompt).toContain("Do not promise how many jobs");
  });

  test("messages must end with the user and stay short", () => {
    expect(trimSupportMessages([{ role: "user", content: "  כמה עולה פנצ'ר?  " }])).toEqual({
      messages: [{ role: "user", content: "כמה עולה פנצ'ר?" }],
    });
    expect("error" in trimSupportMessages([])).toBe(true);
    expect("error" in trimSupportMessages([{ role: "assistant", content: "hi" }])).toBe(true);
    expect("error" in trimSupportMessages([{ role: "user", content: "x".repeat(801) }])).toBe(true);
  });

  test("a user is limited to 30 messages an hour", () => {
    const id = `user-${Date.now()}`;
    for (let i = 0; i < 30; i += 1) expect(allowSupportMessage(id, 1_000)).toBe(true);
    expect(allowSupportMessage(id, 1_000)).toBe(false);
    expect(allowSupportMessage(id, 1_000 + 60 * 60 * 1000)).toBe(true);
  });

  test("an empty key does not call the model", async () => {
    if (env.SUPPORT_BOT_API_KEY) return;
    const app = new Hono();
    app.use("*", async (c, next) => {
      c.set("user", { id: `route-${Date.now()}`, role: "customer" });
      await next();
    });
    app.route("/api/support", supportChatRouter);
    const response = await app.request("/api/support/chat", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ messages: [{ role: "user", content: "כמה עולה פנצ'ר?" }] }),
    });
    expect(response.status).toBe(503);
    const body = await response.json();
    expect(body.code).toBe("support_unconfigured");
  });

  test("a reply is read from a chat completion", () => {
    expect(readSupportReply({ choices: [{ message: { content: " 250 ש״ח " } }] })).toBe("250 ש״ח");
    expect(readSupportReply({})).toBeNull();
  });
});