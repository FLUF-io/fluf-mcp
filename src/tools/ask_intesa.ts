import { z } from "zod";
import { FlufClient } from "../client.js";

export const askIntesaSchema = {
  message: z
    .string()
    .min(1)
    .describe("What to ask or tell Intesa, in plain language."),
  conversation_id: z
    .number()
    .int()
    .optional()
    .describe(
      "Continue an existing conversation. Omit to start a new one — the id is " +
        "returned so follow-up calls can thread onto it."
    ),
  mode: z
    .enum(["standard", "advanced", "max"])
    .optional()
    .describe(
      "How much work Intesa puts into this one request. `standard` (default) is " +
        "free. `advanced` is a stronger assistant for 5 credits; `max` thinks " +
        "longer for 10 credits. Credits come from the seller's FLUF balance, so " +
        "use a paid mode only when the seller asked for it. They are returned if " +
        "the request cannot be completed; `credits_used` says what was charged."
    ),
};

export const askIntesaDescription =
  "Ask Intesa, the FLUF assistant that runs inside the seller's own account. " +
  "Intesa can diagnose why a channel stopped syncing, explain a listing error, " +
  "run bulk jobs, search the seller's history and read FLUF's support docs, which " +
  "the other tools here do not cover. Suited to diagnostic or open-ended " +
  "questions, e.g. 'why did my last five Vinted listings fail?'. Replies can take " +
  "up to a minute because Intesa runs its own multi-step tool loop.";

interface ChatResponse {
  success?: boolean;
  conversation_id?: number;
  assistant_message_id?: number;
  response?: string;
  tool_calls?: Array<{ name?: string; tool_name?: string }>;
  tokens_used?: number;
  mode?: string;
  credits_used?: number;
}

export async function runAskIntesa(
  client: FlufClient,
  args: { message: string; conversation_id?: number; mode?: string }
) {
  // The non-streaming /chat path is the right one here: MCP is request/response,
  // and /chat/stream's SSE frames would have to be buffered back into a single
  // string anyway. The trade-off is latency — Intesa runs up to 15 tool
  // iterations server-side before it answers.
  const res = await client.request<ChatResponse>(
    "POST",
    "/wp-json/fc/agent/v1/chat",
    {
      message: args.message,
      ...(args.conversation_id
        ? { conversation_id: args.conversation_id }
        : {}),
      ...(args.mode ? { mode: args.mode } : {}),
    }
  );

  // Surface which tools Intesa ran. Without this the caller cannot tell an
  // answer that acted on the account from one that only talked about it.
  const toolsUsed = (res.tool_calls ?? [])
    .map((t) => t.name || t.tool_name)
    .filter((n): n is string => Boolean(n));

  return {
    reply: res.response ?? "",
    conversation_id: res.conversation_id,
    tools_used: toolsUsed,
    ...(args.mode
      ? { mode: res.mode ?? "standard", credits_used: res.credits_used ?? 0 }
      : {}),
    note: res.response
      ? undefined
      : "Intesa returned an empty reply — it may have timed out mid-answer. Retry, or ask a narrower question.",
  };
}
