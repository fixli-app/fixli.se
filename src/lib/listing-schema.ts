import { z } from "zod";

const optional = (max: number) => z.string().trim().max(max).transform((v) => v || null).nullable();
export const listingSchema = z.object({
  kind: z.enum(["seek", "offer"]),
  title: z.string().trim().min(5).max(80),
  description: z.string().trim().min(20).max(4000),
  category_id: z.number().int().positive(),
  price_type: z.enum(["fixed", "hourly", "offers", "swap"]),
  price_amount: z.number().int().min(1).max(1_000_000).nullable(),
  swap_offer: optional(300),
  timing: z.enum(["date", "flexible", "asap", "recurring"]),
  starts_on: z.iso.date().nullable(),
  recurrence: optional(120),
  urgent: z.boolean(),
  city: z.string().trim().min(1).max(80),
  address: optional(200),
  share_address: z.boolean(),
  lat: z.number().min(55).max(70),
  lng: z.number().min(10).max(25),
  contact: z.object({
    phone: optional(30), email: optional(254), other: optional(120),
    show_phone: z.boolean(), show_email: z.boolean(), show_other: z.boolean(),
  }),
});
export type ListingPayload = z.input<typeof listingSchema>;
