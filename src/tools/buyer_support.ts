import { z } from "zod";
import { FlufClient } from "../client.js";

// Buyer support (paid add-on): the seller's conversations with buyers across every
// connected marketplace, and the support agent that answers them from the seller's rules.
// Mirrors the buyer-support tools in the hosted MCP server — keep names,
// descriptions and arguments in step. Routes: the hosted MCP server.

const REF = /^\d+-[A-Za-z0-9]+$/;

function checkRef(ref: string): string {
  if (!REF.test(ref)) {
    throw new Error("ref must be the `ref` of a conversation from list_buyer_conversations.");
  }
  return ref;
}

const ruleSchema = z.object({
  id: z.string().optional().describe("The id of an existing rule. Omit for a new rule."),
  text: z.string().describe("The rule, in plain words. At most 600 characters."),
});

export const listBuyerConversationsSchema = {
  channel: z
    .string()
    .optional()
    .describe("Only this channel; list_channels returns the ids. Omit for all."),
  waiting: z
    .boolean()
    .optional()
    .describe("True = only conversations where the buyer wrote last and nobody has answered."),
  limit: z.number().int().min(1).max(100).optional().describe("How many to return. Default 30, max 100."),
  since: z
    .string()
    .optional()
    .describe("Only conversations with a message at or after this date, e.g. 2026-12-01 or 2026-12-01T09:00:00Z."),
  cursor: z
    .string()
    .optional()
    .describe("The next_cursor from the previous call, to get the next page of older conversations."),
};
export const listBuyerConversationsDescription =
  "List the seller's conversations with buyers across every connected marketplace and store, " +
  "newest first. Each has a `ref` that get_buyer_conversation and reply_to_buyer take. " +
  "Needs the buyer support add-on.";
export async function runListBuyerConversations(
  client: FlufClient,
  args: z.infer<z.ZodObject<typeof listBuyerConversationsSchema>>
) {
  const params = new URLSearchParams();
  if (args.channel) params.set("channel", args.channel);
  if (args.waiting) params.set("waiting", "1");
  params.set("limit", String(args.limit ?? 30));
  if (args.since) params.set("since", args.since);
  if (args.cursor) params.set("cursor", args.cursor);
  return client.request("GET", `/wp-json/fc/inbox/v1/support/conversations?${params}`);
}

export const getBuyerConversationSchema = {
  ref: z.string().describe("The `ref` of a conversation from list_buyer_conversations."),
};
export const getBuyerConversationDescription =
  "Read one buyer conversation: the messages, and which listing it is about when the " +
  "marketplace says.";
export async function runGetBuyerConversation(
  client: FlufClient,
  args: z.infer<z.ZodObject<typeof getBuyerConversationSchema>>
) {
  return client.request("GET", `/wp-json/fc/inbox/v1/support/conversations/${checkRef(args.ref)}`);
}

export const replyToBuyerSchema = {
  ref: z.string().describe("The `ref` of a conversation from list_buyer_conversations."),
  text: z.string().describe("The message, plain text, at most 2,000 characters."),
};
export const replyToBuyerDescription =
  "Send a message to the buyer in a conversation, as the seller. It is delivered to a real " +
  "person and cannot be unsent, so send only text the user has asked for or approved. Each " +
  "message sent uses 1 credit. Messages go out one at a time with a gap of a minute or so " +
  "between them, so the marketplace does not treat them as spam; the result says when. The same " +
  "text can go to at most 5 buyers an hour. Some " +
  "marketplaces deliver it within a minute rather than instantly; the result says which.";
export async function runReplyToBuyer(
  client: FlufClient,
  args: z.infer<z.ZodObject<typeof replyToBuyerSchema>>
) {
  return client.request(
    "POST",
    `/wp-json/fc/inbox/v1/support/conversations/${checkRef(args.ref)}/reply`,
    { text: args.text }
  );
}

export const getSupportAgentSchema = {
  log: z
    .boolean()
    .optional()
    .describe("True = also return the most recent decisions (buyer message, what it sent or why it left it)."),
};
export const getSupportAgentDescription =
  "Read the seller's buyer support agent: whether it is on, which channels it answers on, the " +
  "seller's rules and shop notes, and what it did in the last 7 days. Pass log=true for its " +
  "recent decisions.";
export async function runGetSupportAgent(
  client: FlufClient,
  args: z.infer<z.ZodObject<typeof getSupportAgentSchema>>
) {
  const agent = await client.request<Record<string, unknown>>("GET", "/wp-json/fc/inbox/v1/agent");
  if (!args.log) return agent;
  const log = await client.request<{ entries?: unknown[] }>("GET", "/wp-json/fc/inbox/v1/agent/log?limit=30");
  return { ...agent, recent: log?.entries ?? [] };
}

export const updateSupportAgentSchema = {
  mode: z
    .enum(["off", "prepare", "auto"])
    .optional()
    .describe(
      "off = does nothing. prepare = writes each reply and leaves it for the seller to send. " +
        "auto = sends replies to buyers by itself."
    ),
  channels: z.array(z.string()).optional().describe("Channels it answers on."),
  rules: z.array(ruleSchema).max(60).optional().describe("The full list of rules."),
  policy: z
    .string()
    .optional()
    .describe("Shop notes the agent may quote: dispatch days, returns, postage. Replaces the current notes."),
};
export const updateSupportAgentDescription =
  "Change the seller's buyer support agent. Only the fields you pass change. `rules` REPLACES " +
  "the whole list, so read it with get_support_agent first and send every rule you want kept " +
  "(with its id) plus any new ones. A rule is one plain-words instruction, e.g. \"Leave anything " +
  "about refunds for us\". Rules apply from the next buyer message. Try a change with " +
  "try_support_agent before saving it.";
export async function runUpdateSupportAgent(
  client: FlufClient,
  args: z.infer<z.ZodObject<typeof updateSupportAgentSchema>>
) {
  const body: Record<string, unknown> = {};
  for (const key of ["mode", "channels", "rules", "policy"] as const) {
    if (args[key] !== undefined) body[key] = args[key];
  }
  return client.request("POST", "/wp-json/fc/inbox/v1/agent", body);
}

export const trySupportAgentSchema = {
  text: z.string().describe("A buyer's message to try."),
  channel: z.string().optional().describe("Which channel to answer as. Optional."),
  rules: z.array(ruleSchema).optional().describe("Rules to try instead of the saved ones."),
  policy: z.string().optional().describe("Shop notes to try instead of the saved ones."),
};
export const trySupportAgentDescription =
  "See what the buyer support agent would do with a buyer's message: reply (and the text), " +
  "leave it for the seller, or skip, with its reason. Sends nothing. Pass `rules` or `policy` " +
  "to try a change before saving it.";
export async function runTrySupportAgent(
  client: FlufClient,
  args: z.infer<z.ZodObject<typeof trySupportAgentSchema>>
) {
  const body: Record<string, unknown> = { text: args.text };
  for (const key of ["channel", "rules", "policy"] as const) {
    if (args[key] !== undefined) body[key] = args[key];
  }
  return client.request("POST", "/wp-json/fc/inbox/v1/agent/try", body);
}
