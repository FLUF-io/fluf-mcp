import { z } from "zod";
import { FlufClient } from "../client.js";

export const relistListingsSchema = {
  channel: z.string().describe("Marketplace to relist on, e.g. 'depop', 'ebay', 'vinted'."),
  product_ids: z
    .array(z.number().int().min(1))
    .min(1)
    .max(500)
    .optional()
    .describe("FLUF product ids from the `fluf_id` field of list_products. Omit when all_on_channel is true."),
  all_on_channel: z
    .boolean()
    .optional()
    .describe("True to relist every in-stock listing on this marketplace (up to 500) instead of product_ids."),
  connection_id: z
    .number()
    .int()
    .min(1)
    .optional()
    .describe("Only for a seller with several stores on this marketplace: the store to relist on."),
  confirmed: z
    .boolean()
    .describe("True only after the seller approves the marketplace and how many listings will be relisted."),
};

// Mirrors FC_MCP_RELIST_DESCRIPTION in the hosted MCP server.
export const relistListingsDescription =
  "Relist the seller's listings on one marketplace: each comes back as a new listing, so likes and views reset, " +
  "and it picks up the seller's current listing settings, such as a new description template. Pass product_ids, " +
  "or all_on_channel: true for every in-stock listing there (max 500). Confirm the marketplace and count with the " +
  "seller before sending confirmed: true. Accepted is not relisted: items are worked through over the next hours; " +
  "follow progress at status_url. Skipped items (sold_out, not_on_channel, already_queued) are normal, do not retry " +
  "them. Relisting is a paid feature, and needs a write-enabled API token.";

export async function runRelistListings(
  client: FlufClient,
  args: z.infer<z.ZodObject<typeof relistListingsSchema>>
) {
  if (args.confirmed !== true) throw new Error("Seller confirmation is required before relisting.");
  const { confirmed: _confirmed, ...body } = args;
  return client.request("POST", "/wp-json/fc/api/v1/relist", body);
}
