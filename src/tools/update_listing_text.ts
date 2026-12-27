import { z } from "zod";
import { FlufClient } from "../client.js";
import { CREDIT_NOTE, EBAY_POLICY_NOTE } from "./products_settings.js";

const MAX_ITEMS = 50;

export const updateListingTextSchema = {
  items: z
    .array(
      z.object({
        vid: z.string().min(1).describe("Product handle, verbatim from the `vid` field of list_products (e.g. 'vinted_123456_0')."),
        title: z
          .string()
          .min(1)
          .max(255)
          .optional()
          .describe("The new title. Max 255 characters; marketplaces may cut it shorter (eBay 80, Vinted 100)."),
        description: z.string().min(1).optional().describe("The new description, plain text. Line breaks are kept."),
        price: z.number().min(0).optional().describe("The new price in the seller's currency, major units (45.00, not 4500)."),
        stock: z.number().int().min(0).optional().describe("The new quantity available. 0 marks it out of stock."),
        ebay_shipping_policy_id: z
          .string()
          .regex(/^\d*$/)
          .optional()
          .describe(EBAY_POLICY_NOTE + " An empty string removes the pick: the store default applies the next time it is listed, and the live listing keeps its policy."),
      })
    )
    .min(1)
    .max(MAX_ITEMS)
    .describe("One entry per product, each with at least one of a new title, description, price, stock or eBay shipping policy."),
  channels: z
    .array(z.string())
    .optional()
    .describe("Only send the change to these marketplaces, e.g. ['vinted']. Omit for every marketplace each item is live on."),
  confirmed: z.boolean().describe("True only after the seller has seen the changes and approved them."),
};

// Mirrors FC_MCP_UPDATE_TEXT_DESCRIPTION in the hosted MCP server.
export const updateListingTextDescription =
  "Change the title, description, price, stock and/or eBay shipping policy of up to 50 of the seller's products in one call and send the " +
  "change to their live marketplace listings. Each item is a `vid` from list_products plus any of a new `title`, " +
  "`description`, `price` (in the seller's currency, major units: 45.00), `stock` (quantity available) or `ebay_shipping_policy_id`; a field left " +
  "out stays as it is. The FLUF product changes too. `channels` (e.g. ['vinted']) limits which marketplaces get the " +
  "change, and the listings elsewhere keep theirs; omit it to update every marketplace the item is live on. Each " +
  "product changed uses 1 credit. Show the seller the changes and get their go-ahead before sending confirmed: true. Listings update in " +
  "the background over the next minutes (`listings_queued` per item); marketplaces run through the seller's browser " +
  "extension or FLUF app need it open. For more than 50 items, call again with the next batch. Needs a write-enabled API token. " +
  CREDIT_NOTE;

type UpdateResult = { fluf_id?: number; updated?: string[]; listings_queued?: string[] };

export async function runUpdateListingText(
  client: FlufClient,
  args: z.infer<z.ZodObject<typeof updateListingTextSchema>>
) {
  if (args.confirmed !== true) {
    throw new Error("Seller confirmation is required: show the seller the changes, then send confirmed: true.");
  }
  const seen = new Set<string>();
  for (const it of args.items) {
    if (!it.title && !it.description && it.price === undefined && it.stock === undefined && it.ebay_shipping_policy_id === undefined) {
      throw new Error(`\`${it.vid}\` has nothing to change: send a \`title\`, \`description\`, \`price\`, \`stock\` or \`ebay_shipping_policy_id\`.`);
    }
    if (seen.has(it.vid)) throw new Error(`\`${it.vid}\` appears twice. Send each product once.`);
    seen.add(it.vid);
  }
  const channels = (args.channels ?? []).map((c) => c.trim().toLowerCase()).filter(Boolean);

  const updated: Array<{ vid: string; fluf_id: number | null; updated: string[]; listings_queued: string[] }> = [];
  const failed: Array<{ vid: string; error: string }> = [];
  for (const it of args.items) {
    const body: Record<string, unknown> = {};
    if (it.title) body.title = it.title;
    if (it.description) body.description = it.description;
    if (it.price !== undefined) body.price = it.price;
    if (it.stock !== undefined) body.stock = it.stock;
    if (it.ebay_shipping_policy_id !== undefined) body.ebay_shipping_policy_id = it.ebay_shipping_policy_id;
    if (channels.length) body.channels = channels;
    try {
      const res = await client.request<UpdateResult>("PATCH", `/wp-json/fc/api/v1/items/${encodeURIComponent(it.vid)}`, body);
      updated.push({
        vid: it.vid,
        fluf_id: res?.fluf_id ?? null,
        updated: res?.updated ?? Object.keys(body).filter((k) => k !== "channels"),
        listings_queued: res?.listings_queued ?? [],
      });
    } catch (e) {
      failed.push({ vid: it.vid, error: e instanceof Error ? e.message.replace(/^FLUF API \S+ \S+ failed: /, "") : String(e) });
    }
  }
  return {
    updated,
    updated_count: updated.length,
    failed,
    note:
      "Listings update in the background over the next few minutes; re-run list_products to see them. " +
      "Do not resend an item that is in `updated`.",
  };
}
