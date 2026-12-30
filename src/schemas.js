import { z } from "zod";
const code = z.string().regex(/^[A-Z0-9][A-Z0-9_-]{0,39}$/);
const name = z
  .string()
  .trim()
  .min(1)
  .max(120)
  .refine((s) => !s.includes("\0"));
const threshold = z.number().int().min(0).max(2147483647);
export const product = z.strictObject({
  sku: code,
  name,
  reorderPoint: threshold.default(0),
});
export const warehouse = z.strictObject({ code, name });
export const update = z
  .strictObject({ name: name.optional(), reorderPoint: threshold.optional() })
  .refine((v) => Object.keys(v).length > 0);
export const movement = z
  .strictObject({
    requestId: z.uuid().toLowerCase(),
    sku: code,
    source: code.optional(),
    destination: code.optional(),
    quantity: z.number().int().positive().max(2147483647),
  })
  .refine((v) => v.source !== v.destination);
export const page = z.strictObject({
  offset: z.coerce.number().int().min(0).max(1000000).default(0),
  limit: z.coerce.number().int().min(1).max(100).default(50),
});
export const filters = page.extend({
  sku: code.optional(),
  warehouse: code.optional(),
});
export const stockFilters = filters.extend({
  low: z.enum(["true", "false"]).optional(),
});
export const skuParams = z.object({ sku: code });
