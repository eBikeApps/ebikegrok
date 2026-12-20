import { getOriginalFetch } from "@vibecodeapp/proxy";
import { Hono } from "hono";
import { env } from "../env";
import {
  allowSupportMessage,
  readSupportReply,
  supportSystemPrompt,
  trimSupportMessages,
  type SupportRole,
} from "../lib/support-bot";

type HonoEnv = {
  Variables: {
    user: { id: string; role?: string | null } | null;
  };
};

export const supportChatRouter = new Hono<HonoEnv>();

function audience(role: string | null | undefined): SupportRole {
  return role === "technician" ? "technician" : "customer";
}

supportChatRouter.post("/chat", async (c) => {
  const user = c.get("user");
  if (!user) return c.body(null, 401);

  const body = await c.req.json().catch(() => null);
  const trimmed = trimSupportMessages(body && typeof body === "object" ? (body as { messages?: unknown }).messages : undefined);
  if ("error" in trimmed) {
    return c.json({ message: "ההודעה לא תקינה" }, 400);
  }
  if (!env.SUPPORT_BOT_API_KEY) {
    return c.json({ code: "support_unconfigured", message: "הצ׳אט עדיין לא מחובר. בינתיים כתבו בוואטסאפ" }, 503);
  }
  if (!allowSupportMessage(user.id)) {
    return c.json({ code: "support_limited", message: "אפשר להמשיך בעוד שעה, או לכתוב בוואטסאפ" }, 429);
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 20000);
  try {
    // The Vibecode proxy intercepts Gemini and answers 401 when no project id is set.
    const response = await getOriginalFetch()(`${env.SUPPORT_BOT_BASE_URL.replace(/\/$/, "")}/chat/completions`, {
      method: "POST",
      signal: controller.signal,
      headers: {
        Authorization: `Bearer ${env.SUPPORT_BOT_API_KEY}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        model: env.SUPPORT_BOT_MODEL,
        temperature: 0.3,
        max_tokens: 500,
        messages: [
          { role: "system", content: supportSystemPrompt(audience(user.role)) },
          ...trimmed.messages,
        ],
      }),
    });
    const payload = await response.json().catch(() => null);
    if (response.status === 429) {
      return c.json({ code: "support_limited", message: "המכסה היומית נגמרה. כתבו בוואטסאפ" }, 429);
    }
    if (!response.ok) {
      console.error("Support bot HTTP", response.status);
      return c.json({ message: "לא הצלחנו לענות עכשיו. נסו שוב או כתבו בוואטסאפ" }, 502);
    }
    const reply = readSupportReply(payload);
    if (!reply) return c.json({ message: "לא הצלחנו לענות עכשיו. נסו שוב או כתבו בוואטסאפ" }, 502);
    return c.json({ reply });
  } catch (error) {
    console.error("Support bot failed", error instanceof Error ? error.name : "error");
    return c.json({ message: "לא הצלחנו לענות עכשיו. נסו שוב או כתבו בוואטסאפ" }, 502);
  } finally {
    clearTimeout(timer);
  }
});
