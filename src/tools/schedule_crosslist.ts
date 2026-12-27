import { z } from "zod";
import { FlufClient } from "../client.js";

export const scheduleCrosslistSchema = {
  vids: z
    .array(z.string())
    .min(1)
    .max(500)
    .describe("Product handles to list, taken verbatim from the `vid` field of list_products (e.g. 'shopify_123456_0')."),
  targets: z
    .array(z.string())
    .min(1)
    .describe("Channels to list on, from list_channels. Append a connection id to pick one of several stores: 'depop:208'."),
  scheduled_at: z
    .string()
    .describe("When the listings go live, in the seller's local time: 'YYYY-MM-DDTHH:MM'. A past time means as soon as possible."),
  tz: z
    .string()
    .optional()
    .describe("IANA timezone for scheduled_at, e.g. 'Europe/London'. Defaults to UTC."),
  channel_times: z
    .record(z.string(), z.string())
    .optional()
    .describe("Per-channel override of scheduled_at, keyed by target: {\"vinted\": \"2026-10-14T20:00\"}."),
  stagger_minutes: z
    .number()
    .int()
    .min(0)
    .max(1440)
    .optional()
    .describe("Minutes between items, so a batch goes out one at a time instead of all at once. 0 = all at once."),
  drop_name: z.string().max(120).optional().describe("Name for this batch, shown as one group on the seller's calendar."),
  confirmed: z
    .boolean()
    .describe("True only after the seller approves the items, channels and time."),
};

// Mirrors FC_MCP_SCHEDULE_DESCRIPTION in the hosted MCP server.
export const scheduleCrosslistDescription =
  "Schedule existing FLUF products to go live on one or more marketplaces at a chosen date and time, instead of " +
  "listing them now. Optional per-channel times, spacing between items and a drop name. Confirm items, channels " +
  "and time with the seller before sending confirmed: true. Accepted is not live: the items are listed when the " +
  "time comes and then appear in the listings log; the seller can see, move or cancel them on the calendar at " +
  "calendar_url. Channels completed by the seller's own extension or app need it open around that time. " +
  "Requires a write-enabled API token.";

export async function runScheduleCrosslist(
  client: FlufClient,
  args: z.infer<z.ZodObject<typeof scheduleCrosslistSchema>>
) {
  if (args.confirmed !== true) throw new Error("Seller confirmation is required before scheduling.");
  const { confirmed: _confirmed, ...body } = args;
  return client.request("POST", "/wp-json/fc/api/v1/schedule", body);
}
