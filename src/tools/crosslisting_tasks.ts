import { z } from "zod";
import { FlufClient } from "../client.js";

const id = () => z.number().int().min(1);
const confirmation = () => z.boolean().describe(
  "Must be true only after the seller approves the exact products, eBay account, daily attempt limit and expiry."
);
export const startCrosslistingTaskSchema = {
  product_ids: z.array(id()).min(1).max(100).describe("Imported FLUF product IDs, from fluf_id in list_products. Not vids."),
  connection_id: id().describe("The eBay connection_id from get_crosslisting_tasks.ebay_accounts."),
  daily_limit: id().max(100).describe("Maximum publish attempts per task per UTC day (1–100)."),
  expires_in_days: id().max(30).describe("Permission lifetime, 1–30 days."),
  confirmed: confirmation(),
};
export const getCrosslistingTasksSchema = {
  task_id: id().optional().describe("Read one task; omit for the latest ten tasks and available eBay accounts."),
  offset: z.number().int().min(0).optional().describe("Item offset for a single task. Default 0."),
  limit: id().max(30).optional().describe("Items for a single task. Default 10, maximum 30. Task lists show three items each."),
};
export const stopCrosslistingTaskSchema = {
  task_id: id().describe("Task to stop."),
  action: z.enum(["pause", "cancel"]).describe("Pause allows resuming before expiry. Cancel is final. Neither undoes listings or work already sent."),
};
export const resumeCrosslistingTaskSchema = {
  task_id: id().describe("An unexpired paused task. Read its scope first; resuming cannot change it."),
  confirmed: confirmation(),
};
export const startCrosslistingTaskDescription = "Start a durable eBay crosslisting task for 1–100 imported FLUF products on one owned account. Confirm products, account, daily attempt cap and expiry with the seller before sending confirmed: true. Work continues after chat closes. Accepted is not live: poll get_crosslisting_tasks. Requires a write-enabled API token.";
export const getCrosslistingTasksDescription = "Read your durable crosslisting tasks and available eBay accounts. Only verified items are confirmed live; pending or verifying is not failure and must not be republished. Read one task to paginate its items. This does not make a fresh marketplace request.";
export const stopCrosslistingTaskDescription = "Pause or cancel your durable crosslisting task. Existing listings and work already sent are not undone. A paused task can resume before its original expiry; a cancelled task cannot. Requires a write-enabled API token.";
export const resumeCrosslistingTaskDescription = "Resume an unexpired paused crosslisting task after the seller confirms its existing scope. Read the task first. Products, account, cap and expiry remain fixed. Requires a write-enabled API token.";

const base = "/wp-json/fc/api/v1/crosslisting-tasks";
function confirmed(value: boolean) {
  if (value !== true) throw new Error("Seller confirmation is required before starting or resuming a task.");
}
export async function runStartCrosslistingTask(client: FlufClient, args: z.infer<z.ZodObject<typeof startCrosslistingTaskSchema>>) {
  confirmed(args.confirmed);
  return client.request("POST", base, args);
}
export async function runGetCrosslistingTasks(client: FlufClient, args: z.infer<z.ZodObject<typeof getCrosslistingTasksSchema>>) {
  const query = new URLSearchParams();
  if (args.offset !== undefined) query.set("offset", String(args.offset));
  if (args.limit !== undefined) query.set("limit", String(args.limit));
  return client.request("GET", base + (args.task_id ? `/${args.task_id}` : "") + (query.size ? `?${query}` : ""));
}
export async function runStopCrosslistingTask(client: FlufClient, args: z.infer<z.ZodObject<typeof stopCrosslistingTaskSchema>>) {
  return client.request("POST", `${base}/${args.task_id}/${args.action}`, {});
}
export async function runResumeCrosslistingTask(client: FlufClient, args: z.infer<z.ZodObject<typeof resumeCrosslistingTaskSchema>>) {
  confirmed(args.confirmed);
  return client.request("POST", `${base}/${args.task_id}/resume`, { confirmed: args.confirmed });
}
