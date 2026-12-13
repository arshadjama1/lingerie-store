import { z } from "zod";

const emptyToNull = (v: string | null) => (v && v.trim().length > 0 ? v : null);

const priceField = z.coerce
  .string()
  .regex(/^\d+(\.\d{1,2})?$/, "Must be a valid price (e.g. 499 or 499.99)");

const variantSchema = z.object({
  id: z.string().optional(),
  sku: z.string().min(1, "SKU is required").max(100),
  size: z.string().max(50).nullable().default(null),
  color: z.string().max(50).nullable().default(null),
  colorHex: z
    .string()
    .regex(/^#[0-9A-Fa-f]{6}$/)
    .nullable()
    .default(null),
  price: priceField,
  mrp: priceField,
  weightGrams: z.coerce.number().int().positive().nullable().default(null),
  isActive: z.boolean().default(true),
  sortOrder: z.number().int().default(0),
  stock: z.number().int().min(0).default(0),
  lowStockAlert: z.number().int().min(0).default(5),
});

const imageSchema = z.object({
  id: z.string().optional(),
  url: z.string().min(1),
  storagePath: z.string().nullable().default(null),
  alt: z.string().max(255).nullable().default(null),
  isPrimary: z.boolean().default(false),
  sortOrder: z.number().int().default(0),
  variantId: z.string().nullable().default(null).transform(emptyToNull),
  variantColor: z
    .string()
    .max(50)
    .nullable()
    .optional()
    .transform((v) => (v && v.trim().length > 0 ? v.trim() : null)),
});

export const adminProductBodySchema = z.object({
  name: z.string().min(1, "Product name is required").max(500),
  slug: z
    .string()
    .min(1, "Slug is required")
    .max(500)
    .regex(
      /^[a-z0-9-]+$/,
      "Slug may only contain lowercase letters, numbers, and hyphens"
    ),
  description: z.string().nullable().default(null).transform(emptyToNull),
  categoryId: z.string().min(1, "Please select a category"),
  brandId: z.string().nullable().default(null).transform(emptyToNull),
  hsnCode: z.string().max(10).nullable().default(null).transform(emptyToNull),
  attributes: z.record(z.string(), z.string()).default({}),
  tags: z.array(z.string()).default([]),
  isActive: z.boolean().default(true),
  isFeatured: z.boolean().default(false),
  metaTitle: z
    .string()
    .max(255)
    .nullable()
    .default(null)
    .transform(emptyToNull),
  metaDesc: z.string().nullable().default(null).transform(emptyToNull),
  variants: z.array(variantSchema).min(1, "At least one variant is required"),
  images: z.array(imageSchema).default([]),
});
