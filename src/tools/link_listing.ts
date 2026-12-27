import { z } from "zod";
import { FlufClient } from "../client.js";
import { CREDIT_NOTE } from "./products_settings.js";

export const linkListingSchema = {
  vid: z.string().min(1).describe("The FLUF product, verbatim from list_products (e.g. 'fluf_123_0')."),
  listing_vid: z
    .string()
    .min(1)
    .describe("The marketplace listing to join to it, verbatim from list_products (e.g. 'ebay_1234567890_0')."),
  confirmed: z.boolean().describe("True only after the seller has approved linking this pair."),
};

// Mirrors FC_MCP_LINK_DESCRIPTION in the hosted MCP server.
export const linkListingDescription =
  "Link a marketplace listing the seller already has to one of their FLUF products, so a sale on either side takes the stock down everywhere and edits reach that listing too: the same as Find & combine duplicates in FLUF. `vid` is the FLUF product (a `fluf_…` vid from list_products); `listing_vid` is the marketplace listing to join to it, verbatim from list_products (e.g. 'ebay_1234567890_0'). A listing already joined to another product is refused: combine those two in FLUF instead. Nothing is published, ended or changed on the marketplace. Each link uses 1 credit; an already-linked pair costs nothing. Confirm the pair with the seller before sending confirmed: true. " + CREDIT_NOTE;

export async function runLinkListing(client: FlufClient, args: z.infer<z.ZodObject<typeof linkListingSchema>>) {
  if (args.confirmed !== true) {
    throw new Error("Seller confirmation is required: show the seller the product and the listing, then send confirmed: true.");
  }
  if (args.listing_vid.startsWith("fluf_")) {
    throw new Error("`listing_vid` is a FLUF product. Pass the marketplace listing, e.g. ebay_1234567890_0.");
  }
  return client.request("POST", `/wp-json/fc/api/v1/items/${encodeURIComponent(args.vid)}/link`, {
    listing_vid: args.listing_vid,
  });
}
