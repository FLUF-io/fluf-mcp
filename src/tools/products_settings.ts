import { z } from "zod";
import { FlufClient } from "../client.js";

// Product creation and settings. Mirrors fc_mcp_listing_tool_defs() and the dispatch in
// the hosted MCP server: the same routes (/fc/api/v1/products, /settings/...), so the
// plan gates, validation and scopes are the server's. Keep names and descriptions in step with it.

const WRITE_PLAN_NOTE =
  "This needs a paid FLUF plan (Starter or above): on the Free plan the call returns a 403 plan error.";
// Mirrors FC_MCP_CREDIT_NOTE in mcp-api.php.
export const CREDIT_NOTE =
  "Works on every FLUF plan, Free included: it uses credits (1 per product changed, per product created without AI, per listing that goes live), and a write that fails costs nothing.";

// Mirrors FC_MCP_EBAY_POLICY_NOTE in the hosted MCP server.
export const EBAY_POLICY_NOTE =
  "eBay shipping (postage) policy id for this product only, instead of the store's default. The ids are in get_channel_settings for ebay (ebay_shipping_policy_id); an unknown id is refused with the list.";

// ---- create_product ----
export const createProductSchema = {
  photos: z
    .array(z.string().min(1))
    .min(1)
    .max(20)
    .describe("Public http(s) image URLs, in order; the first is the cover. JPEG, PNG or WebP."),
  title: z.string().max(255).optional(),
  description: z.string().optional(),
  price: z.number().min(0).optional().describe("In the seller's currency."),
  brand: z.string().optional(),
  category: z.string().optional(),
  condition: z.string().optional(),
  size: z.string().optional(),
  department: z.string().optional(),
  sku: z.string().optional(),
  colours: z.array(z.string()).optional().describe('Colours, e.g. ["Black", "Navy"].'),
  stock: z.number().int().min(0).optional().describe("Units in stock. Default 1."),
  cost: z.number().min(0).optional().describe("What the seller paid, for their own margin."),
  weight: z.number().min(0).optional().describe("Weight in grams."),
  ebay_shipping_policy_id: z.string().optional().describe(EBAY_POLICY_NOTE),
  ai: z
    .boolean()
    .optional()
    .describe("False = no AI: then `title` and `price` are required. Default true."),
};

export const createProductDescription =
  "Create one FLUF product from image URLs and optional details. With `ai` on (the default), FLUF writes any missing " +
  "title, description, category and so on from the photos, which uses AI credits; send `title` and `price` yourself to " +
  "keep your own values. Creates the product in FLUF only: nothing goes live on a marketplace until you call crosslist. " +
  "Returns the new `vid` and `fluf_id`. " +
  CREDIT_NOTE;

export async function runCreateProduct(client: FlufClient, args: Record<string, unknown>) {
  return client.request("POST", "/wp-json/fc/api/v1/products", args);
}

// ---- import_products ----
export const importProductsSchema = {
  csv: z.string().optional().describe("The spreadsheet as CSV text (up to 20 MB). Use this or file_url."),
  file_url: z
    .string()
    .optional()
    .describe("Public http(s) link to a .csv, .xlsx or .zip. Use this or csv."),
  match_by: z
    .enum(["sku", "title"])
    .optional()
    .describe("For a ZIP: how folder names or photos match the rows. Default sku."),
  mapping: z
    .record(z.string(), z.any())
    .optional()
    .describe('Optional {fluf_field: "Column header"} overrides, e.g. {"title": "Item name"}. Omit to use the detected columns.'),
  ai: z.boolean().optional().describe("False = no AI: rows need `title` and `price`. Default true."),
};

export const importProductsDescription =
  "Bulk-create FLUF products from a spreadsheet or a ZIP. Send `csv` (CSV text) or `file_url` (a public http(s) link to a " +
  ".csv, .xlsx or .zip, up to 250 MB). A ZIP holds a spreadsheet and/or one folder of photos per product; the photos " +
  "attach to the matching rows by `match_by` (SKU or title), and with no spreadsheet each folder becomes one product. " +
  "The import runs in the background and returns an import_id: get_import shows each row's progress. " +
  "Creates FLUF products only: nothing goes live on a marketplace. " +
  CREDIT_NOTE;

export async function runImportProducts(client: FlufClient, args: Record<string, unknown>) {
  if (!args.csv && !args.file_url) {
    throw new Error("import_products needs `csv` text or a `file_url`.");
  }
  return client.request("POST", "/wp-json/fc/api/v1/products/import", args);
}

// ---- get_import ----
export const getImportSchema = {
  import_id: z.string().min(1).describe("The import_id that import_products returned."),
};

export const getImportDescription =
  "Read the progress of a product import started with import_products: its status and, per row of the file, " +
  "created (with the product's vid), failed (with the reason) or still processing. Read-only.";

export async function runGetImport(client: FlufClient, args: Record<string, unknown>) {
  const id = String(args.import_id ?? "").trim();
  if (!id) throw new Error("get_import needs an `import_id`.");
  return client.request("GET", `/wp-json/fc/api/v1/products/import/${encodeURIComponent(id)}`);
}

// ---- listing settings ----
const listingSettingsShape = {
  disable_ai: z.boolean().optional().describe("True = no AI writing or pricing on new listings (you supply the details)."),
  disable_ai_price: z.boolean().optional().describe("True = AI writes the details but never sets the price."),
  high_power_mode: z.boolean().optional().describe("True = the stronger AI model, at 1 extra credit per AI listing."),
  auto_remove_bg: z.boolean().optional().describe("True = remove the background from every photo on upload."),
  center_expand: z
    .boolean()
    .optional()
    .describe("True = centre the product and fill a square frame after background removal."),
  smooth_fabric: z
    .boolean()
    .optional()
    .describe("True = smooth creases before background removal (extra credits per photo)."),
  per_marketplace_descriptions: z
    .boolean()
    .optional()
    .describe("True = write a separate description for each marketplace."),
  price_ending: z
    .enum(["", "95", "99"])
    .optional()
    .describe("Charm pricing: '' off, '95' or '99' (e.g. £19.95, £19.99)."),
  auto_bg_new_products: z
    .enum(["", "cover"])
    .optional()
    .describe("Strip the background from the cover photo of every product FLUF imports or creates: 'cover' on, '' off."),
  house_style: z
    .string()
    .max(10000)
    .optional()
    .describe(
      "The house-style rule the AI follows on every listing (tone, sign-offs, what to always say). Replaces the current one; '' clears it. Conditional channel, brand and category rules are kept."
    ),
  listing_lang: z
    .string()
    .optional()
    .describe("Language for AI-written titles and descriptions, ISO 639-1 (e.g. 'de', 'fr'). '' is the default English."),
};

export const getListingSettingsSchema = {};
export const getListingSettingsDescription =
  "Read the seller's listing-creation settings: the AI switches, photo options (background removal, centring, smoothing), " +
  "charm pricing, per-marketplace descriptions, the house-style rule and the listing language. Read-only.";

export async function runGetListingSettings(client: FlufClient) {
  return client.request("GET", "/wp-json/fc/api/v1/settings/listing");
}

export const updateListingSettingsSchema = listingSettingsShape;
export const updateListingSettingsDescription =
  "Change the seller's listing-creation settings. Send only the fields to change, using the keys from get_listing_settings. " +
  "They apply to products created from now on, not to listings already live. Show the seller the change first. " +
  WRITE_PLAN_NOTE;

export async function runUpdateListingSettings(client: FlufClient, args: Record<string, unknown>) {
  if (Object.keys(args).length === 0) {
    throw new Error("Send at least one listing setting to change.");
  }
  return client.request("PATCH", "/wp-json/fc/api/v1/settings/listing", args);
}

// ---- channel settings ----
export const getChannelSettingsSchema = {
  channel: z
    .string()
    .optional()
    .describe("Marketplace id, e.g. 'ebay' or 'depop'. Omit for the list of all marketplaces."),
  connection_id: z
    .number()
    .int()
    .min(1)
    .optional()
    .describe("Only for a seller with several stores on this marketplace: the store."),
};
export const getChannelSettingsDescription =
  "Read the seller's marketplace settings. Omit `channel` for every marketplace with whether it is connected; name one " +
  "(e.g. 'ebay') for its settings with each key's current value. Read-only.";

export async function runGetChannelSettings(
  client: FlufClient,
  args: { channel?: string; connection_id?: number }
) {
  if (!args.channel) {
    return client.request("GET", "/wp-json/fc/api/v1/settings/channels");
  }
  const query = new URLSearchParams();
  if (args.connection_id) query.set("connection_id", String(args.connection_id));
  const qs = query.toString();
  const path = `/wp-json/fc/api/v1/settings/channels/${encodeURIComponent(args.channel.trim().toLowerCase())}`;
  return client.request("GET", qs ? `${path}?${qs}` : path);
}

export const updateChannelSettingsSchema = {
  channel: z.string().describe("Marketplace id, e.g. 'ebay'. From list_channels."),
  settings: z
    .record(z.string(), z.any())
    .describe('Setting key → new value, e.g. {"ebay_auto_relist": true}.'),
  connection_id: z
    .number()
    .int()
    .min(1)
    .optional()
    .describe("Only for a seller with several stores on this marketplace: the store the change is for."),
};
export const updateChannelSettingsDescription =
  "Change one marketplace's settings. `settings` maps each key (read them with get_channel_settings) to its new value; " +
  "a key the marketplace does not have is refused. Some settings need a higher plan, and the call says which. These can " +
  "change live automation such as relisting, pricing and feedback, so show the seller the change and get their go-ahead " +
  "first. " +
  WRITE_PLAN_NOTE;

export async function runUpdateChannelSettings(
  client: FlufClient,
  args: { channel: string; settings: Record<string, unknown>; connection_id?: number }
) {
  const channel = args.channel.trim().toLowerCase();
  if (!channel || Object.keys(args.settings).length === 0) {
    throw new Error("update_channel_settings needs a `channel` and a non-empty `settings` object.");
  }
  const body: Record<string, unknown> = { settings: args.settings };
  if (args.connection_id) body.connection_id = args.connection_id;
  return client.request("PATCH", `/wp-json/fc/api/v1/settings/channels/${encodeURIComponent(channel)}`, body);
}
