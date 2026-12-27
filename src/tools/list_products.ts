import { z } from "zod";
import { FlufClient } from "../client.js";

export const listProductsSchema = {
  source: z
    .string()
    .optional()
    .describe(
      "Filter by the channel a product came FROM (e.g. 'shopify', 'depop'); " +
        "list_channels returns the values valid on this account. Omit for all sources."
    ),
  search: z.string().optional().describe("Search by title or SKU."),
  status: z
    .enum(["active", "sold", "draft", "all"])
    .optional()
    .describe(
      "Listing status. Omit to get in-stock products only (a `search` with no status " +
        "covers sold ones too). 'sold' = products FLUF holds as out of stock, i.e. sold " +
        "on some channel; 'all' = in and out of stock. `status` is FLUF's record of " +
        "what the channel last said, so a listing that has since ended still reads " +
        "'active'; each row's `liveness` field distinguishes live from stale."
    ),
  liveness: z
    .enum(["confirmed", "unconfirmed", "unknown"])
    .optional()
    .describe(
      "Filter by whether a channel has recently confirmed the listing still exists. " +
        "'confirmed' gives the seller's live catalogue, and it narrows `total` as well " +
        "as the rows, which `status` does not."
    ),
  crosslisted_to: z
    .array(z.string())
    .optional()
    .describe("Only products already live on these channels."),
  not_on_platforms: z
    .array(z.string())
    .optional()
    .describe(
      "Only products NOT yet on these channels — the usual way to find crosslist candidates."
    ),
  per_page: z
    .number()
    .int()
    .min(1)
    .max(100)
    .optional()
    .describe("Results per page. Default 20, max 100."),
  page: z.number().int().min(1).optional().describe("1-indexed page. Default 1."),
};

export const listProductsDescription =
  "List the authenticated seller's FLUF products. Each row has a `vid` (the " +
  "product handle that crosslist accepts), title, price, stock, source channel " +
  "and the channels it is already live on. `status` is what the channel last " +
  "reported to FLUF, not a live check, so an ended listing can still read " +
  "'active'. Each row's `liveness` ('confirmed' | 'unconfirmed' | 'unknown'), " +
  "`last_seen_at` and `last_seen_age_hours` say when a channel scan last returned " +
  "that listing. Filtering on `liveness: \"confirmed\"` narrows both the rows and " +
  "`total` to listings a channel has recently confirmed; without it, `total` " +
  "counts the seller's whole listing history. Two 'active' rows for the same item " +
  "are usually one listing that ended and its relist, because channels issue a " +
  "new listing id on relist.";

export async function runListProducts(
  client: FlufClient,
  args: z.infer<z.ZodObject<typeof listProductsSchema>>
) {
  const params = new URLSearchParams();
  if (args.source) params.set("sources", args.source);
  if (args.search) params.set("search", args.search);
  // The server defaults stock_status to 'in_stock', which hides every sold item, and no
  // index row ever carries status 'sold' — so status:"sold" and any search for a sold SKU
  // both returned 0 (a seller's agent filed it as "nothing is marked sold", Sep 2026).
  // Sold = out of stock in FLUF; a search with no status looks across both.
  if (args.status === "sold") {
    params.set("stock_status", "out_of_stock");
  } else if (args.status === "active") {
    params.set("status", "active");
    params.set("stock_status", "in_stock");
  } else if (args.status === "draft") {
    params.set("status", "draft");
  } else if (args.status === "all" || args.search) {
    params.set("stock_status", "all");
  }
  if (args.liveness) params.set("liveness", args.liveness);
  if (args.crosslisted_to?.length)
    params.set("crosslisted_to", args.crosslisted_to.join(","));
  if (args.not_on_platforms?.length)
    params.set("not_on_platforms", args.not_on_platforms.join(","));
  params.set("per_page", String(args.per_page ?? 20));
  params.set("page", String(args.page ?? 1));

  const res = await client.request<{
    listings?: unknown[];
    total?: number;
    pages?: number;
    current_page?: number;
  }>("GET", `/wp-json/fc/listings/v1/listings?${params}`);

  return {
    listings: res?.listings ?? [],
    total: res?.total ?? 0,
    page: res?.current_page ?? 1,
    pages: res?.pages ?? 1,
  };
}
