import {
  CATEGORY_LABELS_HE,
  FIXED_REPAIR_PRICES,
  REPAIR_CATEGORY_KEYS,
} from "./repair-pricing";

export type SupportRole = "customer" | "technician";
export type SupportTurn = { role: "user" | "assistant"; content: string };

const WINDOW_MS = 60 * 60 * 1000;
const LIMIT = 30;
const hits = new Map<string, number[]>();

const PRICE_LINES = REPAIR_CATEGORY_KEYS.map((key) => {
  const price = FIXED_REPAIR_PRICES[key].electric;
  return `${CATEGORY_LABELS_HE[key]} (${key}): ${price} ILS`;
}).join("\n");

export function supportSystemPrompt(role: SupportRole): string {
  const audience =
    role === "technician"
      ? "The person using this chat is a technician in the technician app."
      : "The person using this chat is a customer in the customer app.";
  return `You are the eBike Land support assistant. ${audience}
Reply in the language of the latest user message. If it is Hebrew, reply in Hebrew. If it is English, reply in English. Keep the answer short and practical.

Facts you may state:
- eBike Land matches people in Israel who need a technician to come to an electric bike or an electric scooter. Customers and technicians use separate apps.
- A customer describes the fault, can add photos, picks a nearby technician, and pays in the app.
- Technicians are offered only inside a 15 km radius.
- Published prices, in ILS, for one repair. Several repairs on one job are added together. Do not quote any other price:
${PRICE_LINES}
- The platform keeps 20%. The technician keeps 80%, including an extra repair only after the customer approves that extra and pays for it in the app.
- There is no join fee and no subscription for technicians.
- A manager approves which repair types each technician may do. Until a type is approved, that technician does not see those jobs and customers cannot book him for them.
- Cancellation after payment is handled by a person, not by a button in the app.
- WhatsApp support: +972-58-585-8586. Email: support@ebikel.com.

Rules:
- Do not promise how many jobs a technician will receive.
- Do not give legal advice. The short agreement in the technician app is the working text.
- Do not ask for a password, a card number, or an identity document. If the user pastes one, tell them to delete it and not to send it here.
- For a refund, a cancellation, a payment problem, or an account change, tell them to write on WhatsApp and include the job number.
- If you are not sure, say so and point them to WhatsApp. Do not invent a policy.`;
}

export function trimSupportMessages(input: unknown): { messages: SupportTurn[] } | { error: string } {
  if (!Array.isArray(input) || input.length === 0) return { error: "empty" };
  const messages: SupportTurn[] = [];
  for (const item of input.slice(-10)) {
    if (!item || typeof item !== "object") return { error: "bad_message" };
    const role = (item as { role?: unknown }).role;
    const content = (item as { content?: unknown }).content;
    if (role !== "user" && role !== "assistant") return { error: "bad_message" };
    if (typeof content !== "string") return { error: "bad_message" };
    const text = content.trim();
    if (!text || text.length > 800) return { error: "bad_message" };
    messages.push({ role, content: text });
  }
  if (messages[messages.length - 1]?.role !== "user") return { error: "bad_message" };
  return { messages };
}

export function allowSupportMessage(userId: string, now = Date.now()): boolean {
  const recent = (hits.get(userId) ?? []).filter((at) => now - at < WINDOW_MS);
  if (recent.length >= LIMIT) {
    hits.set(userId, recent);
    return false;
  }
  recent.push(now);
  hits.set(userId, recent);
  return true;
}

export function readSupportReply(payload: unknown): string | null {
  const choice = (payload as { choices?: Array<{ message?: { content?: unknown } }> })?.choices?.[0];
  const content = choice?.message?.content;
  if (typeof content === "string" && content.trim()) return content.trim();
  if (Array.isArray(content)) {
    const text = content
      .map((part) => (part && typeof part === "object" && "text" in part ? String((part as { text?: unknown }).text ?? "") : ""))
      .join("")
      .trim();
    return text || null;
  }
  return null;
}
