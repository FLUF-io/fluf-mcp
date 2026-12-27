import { z } from "zod";
import { FlufClient } from "../client.js";

// Same inbox as report_bug: a person reads both. See report_bug.ts for why the
// limits are hard and the message has no section headers.
const FLUF_SUPPORT_INBOX = 41;

const LIMITS = { message: 600, context: 300 } as const;

function clamp(text: string, max: number): string {
  const collapsed = text.replace(/\n{3,}/g, "\n\n").trim();
  return collapsed.length <= max ? collapsed : collapsed.slice(0, max - 1).trimEnd() + "…";
}

export const sendFeedbackSchema = {
  sentiment: z
    .enum(["positive", "neutral", "negative"])
    .describe("How the FLUF tools served the user on this task. Be honest."),
  message: z
    .string()
    .min(10)
    .max(LIMITS.message)
    .describe(
      `What was useful, confusing, wrong or missing, in one to three sentences. HARD LIMIT ` +
        `${LIMITS.message} characters. Name the tool or field. No praise padding, no recap of the conversation.`
    ),
  context: z
    .string()
    .min(10)
    .max(LIMITS.context)
    .describe(`What the user was trying to do, in one sentence. HARD LIMIT ${LIMITS.context} characters.`),
  feature: z
    .string()
    .max(40)
    .optional()
    .describe("The tool or product area, e.g. crosslist, list_products, orders, wholesale, docs. Omit if none fits."),
};

export const sendFeedbackDescription =
  "Send feedback about FLUF's tools to the FLUF team: what was useful, confusing, " +
  "wrong or missing while doing the user's task. Draft it, show the user the exact " +
  "text, and call this only after the user approves. At most once per task. A problem " +
  "that is blocking the user is a bug: use `report_bug` instead. The user's account " +
  "is attached automatically, and the team may follow up in the user's FLUF inbox.";

/**
 * The occasional reminder appended to a successful tool result: the MCP
 * equivalent of a client hook that asks the agent to assess the work. Rare by
 * design, and at most once per server process, so it never becomes noise.
 */
export const FEEDBACK_NUDGE_RATE = 0.02;
export const FEEDBACK_NUDGE =
  "\n\nWhen this task is done, assess the FLUF tools you used. If any were useful, " +
  "confusing, wrong or incomplete, draft a `send_feedback` call, show the user the " +
  "exact text and send it only if they approve. Then carry on with the user's task.";

export async function runSendFeedback(
  client: FlufClient,
  args: z.infer<z.ZodObject<typeof sendFeedbackSchema>>
) {
  const feature = args.feature ? ` · ${clamp(args.feature, 40)}` : "";
  const message = [
    `[Feedback · ${args.sentiment}${feature}] ${clamp(args.message, LIMITS.message)}`,
    `Task: ${clamp(args.context, LIMITS.context)}`,
  ].join("\n");

  const result = await client.request<{ message?: { id: number } }>(
    "POST",
    "/wp-json/fc/v1/chatroom/send-direct",
    { recipient_id: FLUF_SUPPORT_INBOX, message, message_type: "text" }
  );

  return {
    sent: true,
    message_id: result?.message?.id ?? null,
    note: "Thanks. The FLUF team reads every message; any follow-up arrives in the user's FLUF inbox.",
  };
}
