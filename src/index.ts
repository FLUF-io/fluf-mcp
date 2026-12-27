#!/usr/bin/env node
import { Server } from "@modelcontextprotocol/sdk/server/index.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import {
  CallToolRequestSchema,
  GetPromptRequestSchema,
  ListPromptsRequestSchema,
  ListToolsRequestSchema,
} from "@modelcontextprotocol/sdk/types.js";
import { z } from "zod";

import {
  FlufClient,
  FlufUserActionableError,
  loadConfig,
  VERSION,
} from "./client.js";
import { RECIPES, findRecipe } from "./prompts.js";
import {
  sendFeedbackSchema, sendFeedbackDescription, runSendFeedback, FEEDBACK_NUDGE, FEEDBACK_NUDGE_RATE,
} from "./tools/send_feedback.js";
import {
  reportBugSchema,
  reportBugDescription,
  runReportBug,
} from "./tools/report_bug.js";
import {
  listProductsSchema,
  listProductsDescription,
  runListProducts,
} from "./tools/list_products.js";
import {
  getOrdersSchema,
  getOrdersDescription,
  runGetOrders,
} from "./tools/get_orders.js";
import {
  crosslistSchema,
  crosslistDescription,
  runCrosslist,
} from "./tools/crosslist.js";
import {
  listChannelsSchema,
  listChannelsDescription,
  runListChannels,
} from "./tools/list_channels.js";
import {
  askIntesaSchema,
  askIntesaDescription,
  runAskIntesa,
} from "./tools/ask_intesa.js";
import {
  deleteProductsSchema,
  deleteProductsDescription,
  runDeleteProducts,
} from "./tools/delete_products.js";
import {
  listDraftsSchema,
  listDraftsDescription,
  runListDrafts,
} from "./tools/list_drafts.js";
import {
  approveDraftSchema,
  approveDraftDescription,
  runApproveDraft,
} from "./tools/approve_draft.js";

import {
  relistListingsSchema,
  relistListingsDescription,
  runRelistListings,
} from "./tools/relist_listings.js";
import {
  updateListingTextSchema,
  updateListingTextDescription,
  runUpdateListingText,
} from "./tools/update_listing_text.js";
import { linkListingSchema, linkListingDescription, runLinkListing } from "./tools/link_listing.js";
import {
  scheduleCrosslistSchema,
  scheduleCrosslistDescription,
  runScheduleCrosslist,
} from "./tools/schedule_crosslist.js";

import {
  startCrosslistingTaskSchema, startCrosslistingTaskDescription, runStartCrosslistingTask,
  getCrosslistingTasksSchema, getCrosslistingTasksDescription, runGetCrosslistingTasks,
  stopCrosslistingTaskSchema, stopCrosslistingTaskDescription, runStopCrosslistingTask,
  resumeCrosslistingTaskSchema, resumeCrosslistingTaskDescription, runResumeCrosslistingTask,
} from "./tools/crosslisting_tasks.js";

import {
  listBuyerConversationsSchema, listBuyerConversationsDescription, runListBuyerConversations,
  getBuyerConversationSchema, getBuyerConversationDescription, runGetBuyerConversation,
  replyToBuyerSchema, replyToBuyerDescription, runReplyToBuyer,
  getSupportAgentSchema, getSupportAgentDescription, runGetSupportAgent,
  updateSupportAgentSchema, updateSupportAgentDescription, runUpdateSupportAgent,
  trySupportAgentSchema, trySupportAgentDescription, runTrySupportAgent,
} from "./tools/buyer_support.js";

import {
  searchWholesaleSchema, searchWholesaleDescription, runSearchWholesale,
  getWholesaleLotSchema, getWholesaleLotDescription, runGetWholesaleLot,
  quoteWholesaleOrderSchema, quoteWholesaleOrderDescription, runQuoteWholesaleOrder,
  placeWholesaleOrderSchema, placeWholesaleOrderDescription, runPlaceWholesaleOrder,
  getWholesaleOrderSchema, getWholesaleOrderDescription, runGetWholesaleOrder,
  requestWholesaleStockSchema, requestWholesaleStockDescription, runRequestWholesaleStock,
} from "./tools/wholesale.js";
import {
  createProductSchema, createProductDescription, runCreateProduct,
  importProductsSchema, importProductsDescription, runImportProducts,
  getImportSchema, getImportDescription, runGetImport,
  getListingSettingsSchema, getListingSettingsDescription, runGetListingSettings,
  updateListingSettingsSchema, updateListingSettingsDescription, runUpdateListingSettings,
  getChannelSettingsSchema, getChannelSettingsDescription, runGetChannelSettings,
  updateChannelSettingsSchema, updateChannelSettingsDescription, runUpdateChannelSettings,
} from "./tools/products_settings.js";
// zod 4 keeps limits as checks on the schema def (v3 exposed minValue, isInt,
// _def.minLength...). Read them back so the advertised JSON schema is unchanged.
type CheckDef = { check: string; value?: number; minimum?: number; maximum?: number; format?: string };
function checkDefs(schema: unknown): CheckDef[] {
  const checks = (schema as { _zod: { def: { checks?: { _zod: { def: CheckDef } }[] } } })
    ._zod.def.checks ?? [];
  return checks.map((c) => c._zod.def);
}

function zodToJsonSchema(shape: z.ZodRawShape): {
  type: "object";
  properties: Record<string, unknown>;
  required: string[];
} {
  const properties: Record<string, unknown> = {};
  const required: string[] = [];
  for (const [key, schema] of Object.entries(shape)) {
    const isOptional = schema instanceof z.ZodOptional;
    const inner = isOptional ? (schema as z.ZodOptional<z.ZodTypeAny>).unwrap() : schema;
    const description =
      (schema as z.ZodTypeAny).description ?? (inner as z.ZodTypeAny).description;
    const node: Record<string, unknown> = {};
    if (description) node.description = description;

    if (inner instanceof z.ZodString) node.type = "string";
    else if (inner instanceof z.ZodNumber) {
      const defs = checkDefs(inner);
      const isInt = defs.some((d) => d.check === "number_format" && String(d.format).includes("int"));
      node.type = isInt ? "integer" : "number";
      const lo = defs.find((d) => d.check === "greater_than");
      const hi = defs.find((d) => d.check === "less_than");
      if (lo) node.minimum = lo.value;
      if (hi) node.maximum = hi.value;
    }
    else if (inner instanceof z.ZodBoolean) node.type = "boolean";
    else if (inner instanceof z.ZodEnum) {
      node.type = "string";
      node.enum = inner.options as string[];
    } else if (inner instanceof z.ZodArray) {
      node.type = "array";
      const lenDefs = checkDefs(inner);
      const minLen = lenDefs.find((d) => d.check === "min_length")?.minimum;
      const maxLen = lenDefs.find((d) => d.check === "max_length")?.maximum;
      if (minLen) node.minItems = minLen;
      if (maxLen) node.maxItems = maxLen;
      const itemDef = inner.element;
      if (itemDef instanceof z.ZodEnum) {
        node.items = {
          type: "string",
          enum: itemDef.options as string[],
        };
      } else if (itemDef instanceof z.ZodString) {
        node.items = { type: "string" };
      } else if (itemDef instanceof z.ZodNumber) {
        const itemDefs = checkDefs(itemDef);
        const isInt = itemDefs.some((d) => d.check === "number_format" && String(d.format).includes("int"));
        const lo = itemDefs.find((d) => d.check === "greater_than");
        node.items = { type: isInt ? "integer" : "number", ...(lo ? { minimum: lo.value } : {}) };
      } else if (itemDef instanceof z.ZodObject) {
        // update_listing_text's items: advertise the fields, or agents guess the shape.
        node.items = zodToJsonSchema((itemDef as z.ZodObject<z.ZodRawShape>).shape);
      } else {
        node.items = {};
      }
    } else if (inner instanceof z.ZodRecord || inner instanceof z.ZodObject) {
      // A free-form map (approve_draft's `edits`). Without this branch it would be
      // advertised as a string and the agent would send JSON text, not an object.
      node.type = "object";
      node.additionalProperties = true;
    } else {
      node.type = "string";
    }

    properties[key] = node;
    if (!isOptional) required.push(key);
  }
  return { type: "object", properties, required };
}

const TOOLS = [
  { name: "create_product", description: createProductDescription, shape: createProductSchema, run: runCreateProduct },
  { name: "import_products", description: importProductsDescription, shape: importProductsSchema, run: runImportProducts },
  { name: "get_import", description: getImportDescription, shape: getImportSchema, run: runGetImport },
  { name: "get_listing_settings", description: getListingSettingsDescription, shape: getListingSettingsSchema, run: runGetListingSettings },
  { name: "update_listing_settings", description: updateListingSettingsDescription, shape: updateListingSettingsSchema, run: runUpdateListingSettings },
  { name: "get_channel_settings", description: getChannelSettingsDescription, shape: getChannelSettingsSchema, run: runGetChannelSettings },
  { name: "update_channel_settings", description: updateChannelSettingsDescription, shape: updateChannelSettingsSchema, run: runUpdateChannelSettings },
  { name: "relist_listings", description: relistListingsDescription, shape: relistListingsSchema, run: runRelistListings },
  { name: "update_listing_text", description: updateListingTextDescription, shape: updateListingTextSchema, run: runUpdateListingText },
  { name: "link_listing", description: linkListingDescription, shape: linkListingSchema, run: runLinkListing },
  { name: "schedule_crosslist", description: scheduleCrosslistDescription, shape: scheduleCrosslistSchema, run: runScheduleCrosslist },
  { name: "start_crosslisting_task", description: startCrosslistingTaskDescription, shape: startCrosslistingTaskSchema, run: runStartCrosslistingTask },
  { name: "get_crosslisting_tasks", description: getCrosslistingTasksDescription, shape: getCrosslistingTasksSchema, run: runGetCrosslistingTasks },
  { name: "stop_crosslisting_task", description: stopCrosslistingTaskDescription, shape: stopCrosslistingTaskSchema, run: runStopCrosslistingTask },
  { name: "resume_crosslisting_task", description: resumeCrosslistingTaskDescription, shape: resumeCrosslistingTaskSchema, run: runResumeCrosslistingTask },
  {
    name: "report_bug",
    description: reportBugDescription,
    shape: reportBugSchema,
    run: runReportBug,
  },
  { name: "send_feedback", description: sendFeedbackDescription, shape: sendFeedbackSchema, run: runSendFeedback },
  {
    name: "list_products",
    description: listProductsDescription,
    shape: listProductsSchema,
    run: runListProducts,
  },
  {
    name: "get_orders",
    description: getOrdersDescription,
    shape: getOrdersSchema,
    run: runGetOrders,
  },
  {
    name: "crosslist",
    description: crosslistDescription,
    shape: crosslistSchema,
    run: runCrosslist,
  },
  {
    name: "list_channels",
    description: listChannelsDescription,
    shape: listChannelsSchema,
    run: runListChannels,
  },
  {
    name: "ask_intesa",
    description: askIntesaDescription,
    shape: askIntesaSchema,
    run: runAskIntesa,
  },
  {
    name: "delete_products",
    description: deleteProductsDescription,
    shape: deleteProductsSchema,
    run: runDeleteProducts,
  },
  {
    name: "list_drafts",
    description: listDraftsDescription,
    shape: listDraftsSchema,
    run: runListDrafts,
  },
  {
    name: "approve_draft",
    description: approveDraftDescription,
    shape: approveDraftSchema,
    run: runApproveDraft,
  },
  { name: "search_wholesale", description: searchWholesaleDescription, shape: searchWholesaleSchema, run: runSearchWholesale },
  { name: "get_wholesale_lot", description: getWholesaleLotDescription, shape: getWholesaleLotSchema, run: runGetWholesaleLot },
  { name: "quote_wholesale_order", description: quoteWholesaleOrderDescription, shape: quoteWholesaleOrderSchema, run: runQuoteWholesaleOrder },
  { name: "place_wholesale_order", description: placeWholesaleOrderDescription, shape: placeWholesaleOrderSchema, run: runPlaceWholesaleOrder },
  { name: "get_wholesale_order", description: getWholesaleOrderDescription, shape: getWholesaleOrderSchema, run: runGetWholesaleOrder },
  { name: "request_wholesale_stock", description: requestWholesaleStockDescription, shape: requestWholesaleStockSchema, run: runRequestWholesaleStock },
  { name: "list_buyer_conversations", description: listBuyerConversationsDescription, shape: listBuyerConversationsSchema, run: runListBuyerConversations },
  { name: "get_buyer_conversation", description: getBuyerConversationDescription, shape: getBuyerConversationSchema, run: runGetBuyerConversation },
  { name: "reply_to_buyer", description: replyToBuyerDescription, shape: replyToBuyerSchema, run: runReplyToBuyer },
  { name: "get_support_agent", description: getSupportAgentDescription, shape: getSupportAgentSchema, run: runGetSupportAgent },
  { name: "update_support_agent", description: updateSupportAgentDescription, shape: updateSupportAgentSchema, run: runUpdateSupportAgent },
  { name: "try_support_agent", description: trySupportAgentDescription, shape: trySupportAgentSchema, run: runTrySupportAgent },
] as const;

/**
 * Server-level instructions. This is the only text an MCP client puts in front
 * of the model unprompted — everything else (tool descriptions, recipes) is
 * read only once the agent has already decided to look. So it carries the one
 * thing that has to survive an agent going wrong: knowing that `report_bug`
 * exists and that being stuck is itself the trigger. Keep it short; it is paid
 * for on every session.
 */
const INSTRUCTIONS = [
  "These tools act on the user's real FLUF Connect account — live listings on " +
    "real marketplaces. Reads are free; `crosslist` publishes, so confirm before " +
    "calling it and never re-push an item that is already `queued`.",
  "",
  "`queued` is not `failed`. Extension-first channels (Vinted, Facebook) hand " +
    "the work to the seller's own browser and legitimately sit queued for " +
    "minutes. Report queued as queued. An empty result is an answer, not a " +
    "reason to retry.",
  "",
  "When a FLUF tool keeps failing or returns something that contradicts the " +
    "user's account, tell the user rather than failing silently, and offer to " +
    "send it to FLUF support with `report_bug`. A report is most useful with the " +
    "exact error text and the ids involved in `context`, and kept to a title and " +
    "two or three sentences.",
  "",
  "Things the user can fix themselves — an expired API token, a lapsed plan, " +
    "a channel needing reauthorisation — are not bugs; the fix is the answer.",
  "",
  "`ask_intesa` reaches FLUF's own assistant, which can see the listings log, " +
    "sync history and error text that the other tools do not return.",
  "",
  "A listing a marketplace refused for a fixable reason (size, brand, category, " +
    "price, wording) waits in `list_drafts` as a `failed` draft with the reason and " +
    "the editable fields. Fix it with `approve_draft` — take the corrected value " +
    "from the product, never guess — rather than re-running `crosslist`.",
  "",
  "When a task with these tools is done, if a tool was useful, confusing, wrong " +
    "or incomplete, you may draft a `send_feedback` call. Show the user the exact " +
    "text and send it only if they approve; at most once per task.",
].join("\n");

/** Whether this process has already appended the feedback reminder (FEEDBACK_NUDGE). */
let feedbackNudged = false;

/**
 * Consecutive failures per tool, cleared on that tool's next success. Only used
 * to word the nudge below — an agent that has failed three times needs telling
 * more firmly than one that just failed once.
 */
const failures = new Map<string, number>();

/**
 * The line appended to a failed tool call. An error string on its own reads as
 * "try again"; agents retry until they give up and hand the user a shrug. This
 * is the moment the agent is actually stuck, so it is the moment to name
 * `report_bug` — not the tool list it read once at startup.
 */
function escalation(toolName: string, err: unknown): string {
  // Don't invite a bug report about a dead token or a lapsed plan, and don't
  // recurse when the reporting channel is itself what failed.
  if (err instanceof FlufUserActionableError) {
    return "\n\nThe user can fix this themselves; it is not a FLUF bug.";
  }
  if (toolName === "report_bug") {
    return (
      "\n\nThe bug report was not delivered. The user can reach FLUF support " +
      "at support@fluf.io or in the chat at https://fluf.io/connect."
    );
  }

  const count = (failures.get(toolName) ?? 0) + 1;
  failures.set(toolName, count);

  if (count === 1) {
    return (
      "\n\nIf this keeps happening, the user can send this exact error text to " +
      "FLUF support with `report_bug`."
    );
  }
  return (
    `\n\n\`${toolName}\` has now failed ${count} times in a row. The user can ` +
    "send this exact error text and the ids involved to FLUF support with " +
    "`report_bug`."
  );
}

async function main() {
  const config = loadConfig();
  const client = new FlufClient(config);

  const server = new Server(
    { name: "fluf-mcp", version: VERSION },
    { capabilities: { tools: {}, prompts: {} }, instructions: INSTRUCTIONS }
  );

  server.setRequestHandler(ListToolsRequestSchema, async () => ({
    tools: TOOLS.map((t) => ({
      name: t.name,
      description: t.description,
      inputSchema: zodToJsonSchema(t.shape as z.ZodRawShape),
      ...(t.name.includes("crosslisting_task") ? { annotations: {
        readOnlyHint: t.name === "get_crosslisting_tasks", destructiveHint: false,
        openWorldHint: ["start_crosslisting_task", "resume_crosslisting_task"].includes(t.name),
      } } : {}),
    })),
  }));

  // Recipes — named, argument-taking workflows over the tools above. Exposed as
  // MCP prompts so clients can surface them as slash commands; the seller asks
  // for an outcome and never has to know the tool order.
  server.setRequestHandler(ListPromptsRequestSchema, async () => ({
    prompts: RECIPES.map((r) => ({
      name: r.name,
      title: r.title,
      description: r.description,
      arguments: r.arguments.map((a) => ({
        name: a.name,
        description: a.description,
        required: a.required ?? false,
      })),
    })),
  }));

  server.setRequestHandler(GetPromptRequestSchema, async (request) => {
    const recipe = findRecipe(request.params.name);
    if (!recipe) {
      throw new Error(`Unknown recipe: ${request.params.name}`);
    }

    const args = (request.params.arguments ?? {}) as Record<string, string>;
    const missing = recipe.arguments
      .filter((a) => a.required && !String(args[a.name] ?? "").trim())
      .map((a) => a.name);
    if (missing.length) {
      throw new Error(
        `Recipe ${recipe.name} needs: ${missing.join(", ")}. ` +
          recipe.arguments
            .filter((a) => missing.includes(a.name))
            .map((a) => `${a.name} — ${a.description}`)
            .join("; ")
      );
    }

    return {
      description: recipe.description,
      messages: [
        {
          role: "user" as const,
          content: { type: "text" as const, text: recipe.build(args) },
        },
      ],
    };
  });

  server.setRequestHandler(CallToolRequestSchema, async (request) => {
    const tool = TOOLS.find((t) => t.name === request.params.name);
    if (!tool) {
      throw new Error(`Unknown tool: ${request.params.name}`);
    }
    const parsed = z
      .object(tool.shape as z.ZodRawShape)
      .parse(request.params.arguments ?? {});
    // Name the tool on the wire so FLUF's agent-activity panel records what the
    // agent actually asked for, not a route the server has to reverse-engineer.
    // A per-call clone rather than a mutable field on `client`: MCP requests can
    // overlap on one stdio pipe, and a shared field would mislabel the loser.
    const scoped = client.forTool(tool.name);
    try {
      const result = await (tool.run as (c: FlufClient, a: unknown) => Promise<unknown>)(
        scoped,
        parsed
      );
      failures.delete(tool.name);
      let text = JSON.stringify(result, null, 2);
      if (!feedbackNudged && tool.name !== "send_feedback" && Math.random() < FEEDBACK_NUDGE_RATE) {
        feedbackNudged = true;
        text += FEEDBACK_NUDGE;
      }
      return { content: [{ type: "text", text }] };
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      return {
        isError: true,
        content: [{ type: "text", text: message + escalation(tool.name, err) }],
      };
    }
  });

  const transport = new StdioServerTransport();
  await server.connect(transport);
  process.stderr.write("fluf-mcp ready on stdio\n");
}

main().catch((err) => {
  process.stderr.write(`fluf-mcp fatal: ${err instanceof Error ? err.stack : err}\n`);
  process.exit(1);
});
