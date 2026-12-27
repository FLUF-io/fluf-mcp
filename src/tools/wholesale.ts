import { z } from "zod";
import { FlufClient } from "../client.js";

// Wholesale sourcing: bulk stock a seller can buy to resell. Mirrors
// fc_mcp_wholesale_tool_defs() in the hosted MCP server.

const items = z
  .array(
    z.object({
      lot_id: z.number().int().describe("Lot id from search_wholesale"),
      qty: z.number().int().min(1).describe("In the lot's unit (piece, kg, bale); at least its moq"),
    })
  )
  .min(1)
  .describe("Lots and quantities.");
const country = z
  .string()
  .optional()
  .describe("Delivery country, ISO 3166 alpha-2 (e.g. GB). Defaults to the seller's billing country.");

export const searchWholesaleSchema = {
  query: z.string().optional().describe('Free text, e.g. "carhartt jackets"'),
  category: z.string().optional(),
  grade: z.string().optional(),
  brand: z.string().optional(),
  max_unit_price: z.number().optional().describe("In the seller's currency"),
  location: z.string().optional().describe("Supplier country, ISO alpha-2"),
  page: z.number().int().min(1).optional().describe("1-indexed page. Default 1."),
};
export const searchWholesaleDescription =
  "Wholesale sourcing: search bulk stock to buy and resell, direct from wholesale suppliers " +
  "(clothing by the kg, piece or bale, returns and more). Returns price per unit, minimum order " +
  "(moq), stock, supplier country and a link. Prices are in the supplier's currency, with an " +
  "approximate conversion to the seller's.";
export async function runSearchWholesale(
  client: FlufClient,
  args: z.infer<z.ZodObject<typeof searchWholesaleSchema>>
) {
  const p = new URLSearchParams({ page: String(args.page ?? 1) });
  if (args.query) p.set("q", args.query);
  for (const k of ["category", "grade", "brand", "location"] as const) if (args[k]) p.set(k, args[k]!);
  if (args.max_unit_price) p.set("max_unit_price", String(args.max_unit_price));
  const res = await client.request<{ listings?: unknown[]; currency?: string }>(
    "GET",
    `/wp-json/fc/v1/sourcing/wholesale?${p}`
  );
  const lots = res?.listings ?? [];
  return {
    lots,
    currency: res?.currency ?? "",
    note: lots.length
      ? "Price with quote_wholesale_order (qty at least moq)."
      : "Nothing matched. Try a broader query, or request_wholesale_stock.",
  };
}

export const getWholesaleLotSchema = { lot_id: z.number().int() };
export const getWholesaleLotDescription =
  "Full details of one wholesale lot: description, photos, grade, pieces, weight, moq, minimum spend, stock and supplier.";
export async function runGetWholesaleLot(client: FlufClient, args: { lot_id: number }) {
  return client.request("GET", `/wp-json/fc/v1/sourcing/wholesale/lot/${args.lot_id}`);
}

export const quoteWholesaleOrderSchema = { items, country };
export const quoteWholesaleOrderDescription =
  "Exact delivered price of a wholesale order before placing it, per supplier: goods, carriage, " +
  "VAT, the 5% buyer protection fee and total, plus anything blocking it (supplier minimum, sold out). Creates nothing.";
export async function runQuoteWholesaleOrder(
  client: FlufClient,
  args: z.infer<z.ZodObject<typeof quoteWholesaleOrderSchema>>
) {
  return client.request("POST", "/wp-json/fc/v1/sourcing/wholesale/quote", args);
}

export const placeWholesaleOrderSchema = {
  items,
  country,
  address: z.string().optional().describe("Full delivery address with postcode, if not the billing address"),
  name: z.string().optional().describe("Business or recipient name, if not the account name"),
};
export const placeWholesaleOrderDescription =
  "Place a wholesale order for the seller, delivered to their FLUF billing address unless another " +
  "is given. Returns a pay_url per supplier: the seller opens it and pays by card; nothing is charged " +
  "by this call. Payment is held until the seller confirms the goods arrived as described. Unpaid " +
  "orders expire after 24 hours and hold no stock. Confirm the quote_wholesale_order total with the seller first.";
export async function runPlaceWholesaleOrder(
  client: FlufClient,
  args: z.infer<z.ZodObject<typeof placeWholesaleOrderSchema>>
) {
  return client.request("POST", "/wp-json/fc/v1/sourcing/wholesale/order", args);
}

export const getWholesaleOrderSchema = { reference: z.string() };
export const getWholesaleOrderDescription =
  "Status of one of the seller's wholesale orders by reference: awaiting payment (confirmed), paid " +
  "or completed, with its pay link while unpaid.";
export async function runGetWholesaleOrder(client: FlufClient, args: { reference: string }) {
  return client.request("POST", "/wp-json/fc/v1/sourcing/wholesale/order-status", args);
}

export const requestWholesaleStockSchema = {
  description: z.string().describe("What, grade or condition, any brands"),
  quantity: z.string().optional().describe('e.g. "200kg a month"'),
  budget: z.string().optional().describe('e.g. "£5/kg"'),
  country,
};
export const requestWholesaleStockDescription =
  "Ask wholesale suppliers for stock the catalogue does not show. Their offers are emailed to the seller.";
export async function runRequestWholesaleStock(
  client: FlufClient,
  args: z.infer<z.ZodObject<typeof requestWholesaleStockSchema>>
) {
  return client.request("POST", "/wp-json/fc/v1/sourcing/wholesale/request", args);
}
