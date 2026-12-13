import { db } from "@/db";
import {
  brands,
  categories,
  inventory,
  productImages,
  productVariants,
  products,
} from "@/db/schema";
import { createId } from "@paralleldrive/cuid2";
import { and, asc, desc, eq, ilike, notInArray, or, sql } from "drizzle-orm";
import "server-only";

import { ConflictError, ValidationError } from "@/lib/errors";

import type {
  AdminBrandOption,
  AdminCatalogStats,
  AdminCategoryOption,
  AdminProductDetail,
  AdminProductImageInput,
  AdminProductInput,
  ListAdminProductsParams,
  ListAdminProductsResult,
} from "./types";

export async function listAdminProducts(
  params: ListAdminProductsParams
): Promise<ListAdminProductsResult> {
  const page = params.page ?? 1;
  const limit = params.limit ?? 10;
  const offset = (page - 1) * limit;

  const conditions = [];

  if (params.search) {
    conditions.push(
      or(
        ilike(products.name, `%${params.search}%`),
        ilike(products.slug, `%${params.search}%`)
      )
    );
  }

  if (params.categoryId) {
    conditions.push(eq(products.categoryId, params.categoryId));
  }

  if (params.isActive !== undefined) {
    conditions.push(eq(products.isActive, params.isActive));
  }

  if (params.stockStatus) {
    if (params.stockStatus === "in_stock") {
      conditions.push(
        sql`(SELECT COALESCE(SUM(i.quantity), 0) FROM product_variants pv LEFT JOIN inventory i ON i.variant_id = pv.id WHERE pv.product_id = ${products.id} AND pv.is_active = true) > 0`
      );
    } else if (params.stockStatus === "low_stock") {
      conditions.push(
        sql`(SELECT COALESCE(SUM(i.quantity), 0) FROM product_variants pv LEFT JOIN inventory i ON i.variant_id = pv.id WHERE pv.product_id = ${products.id} AND pv.is_active = true) > 0 AND (SELECT COALESCE(SUM(i.quantity), 0) FROM product_variants pv LEFT JOIN inventory i ON i.variant_id = pv.id WHERE pv.product_id = ${products.id} AND pv.is_active = true) <= 10`
      );
    } else if (params.stockStatus === "out_of_stock") {
      conditions.push(
        sql`(SELECT COALESCE(SUM(i.quantity), 0) FROM product_variants pv LEFT JOIN inventory i ON i.variant_id = pv.id WHERE pv.product_id = ${products.id} AND pv.is_active = true) = 0`
      );
    }
  }

  const baseQuery = db
    .select({
      id: products.id,
      name: products.name,
      slug: products.slug,
      categoryId: products.categoryId,
      categoryName: categories.name,
      brandId: products.brandId,
      brandName: brands.name,
      isActive: products.isActive,
      isFeatured: products.isFeatured,
      createdAt: products.createdAt,
      variantCount: sql<number>`(SELECT COUNT(*)::int FROM product_variants pv WHERE pv.product_id = ${products.id})`,
      totalStock: sql<number>`(SELECT COALESCE(SUM(i.quantity), 0)::int FROM product_variants pv LEFT JOIN inventory i ON i.variant_id = pv.id WHERE pv.product_id = ${products.id})`,
      minPrice: sql<string>`(SELECT COALESCE(MIN(pv.price), 0)::text FROM product_variants pv WHERE pv.product_id = ${products.id})`,
      maxPrice: sql<string>`(SELECT COALESCE(MAX(pv.price), 0)::text FROM product_variants pv WHERE pv.product_id = ${products.id})`,
      primaryImageUrl: sql<
        string | null
      >`(SELECT pi.url FROM product_images pi WHERE pi.product_id = ${products.id} ORDER BY pi.is_primary DESC, pi.variant_id IS NULL DESC, pi.sort_order ASC LIMIT 1)`,
    })
    .from(products)
    .leftJoin(categories, eq(products.categoryId, categories.id))
    .leftJoin(brands, eq(products.brandId, brands.id))
    .where(and(...conditions));

  const items = await baseQuery
    .orderBy(desc(products.createdAt))
    .limit(limit)
    .offset(offset);

  const countQuery = await db
    .select({ count: sql<number>`count(*)::int` })
    .from(products)
    .leftJoin(categories, eq(products.categoryId, categories.id))
    .leftJoin(brands, eq(products.brandId, brands.id))
    .where(and(...conditions));

  const total = countQuery[0]?.count ?? 0;

  return {
    products: items.map((p) => ({
      ...p,
      categoryName: p.categoryName || "Uncategorized",
    })),
    total,
    page,
    totalPages: Math.ceil(total / limit),
  };
}

export async function getAdminProductById(
  id: string
): Promise<AdminProductDetail | null> {
  const product = await db.query.products.findFirst({
    where: eq(products.id, id),
    with: {
      category: true,
      brand: true,
      variants: {
        orderBy: [asc(productVariants.sortOrder)],
        with: {
          inventory: true,
        },
      },
      images: {
        orderBy: [asc(productImages.sortOrder)],
      },
    },
  });

  if (!product) return null;

  return {
    id: product.id,
    name: product.name,
    slug: product.slug,
    description: product.description,
    categoryId: product.categoryId,
    categoryName: product.category?.name ?? "",
    categoryPath: product.categoryPath,
    brandId: product.brandId,
    brandName: product.brand?.name ?? null,
    hsnCode: product.hsnCode,
    attributes: product.attributes as Record<string, string>,
    tags: product.tags,
    isActive: product.isActive,
    isFeatured: product.isFeatured,
    metaTitle: product.metaTitle,
    metaDesc: product.metaDesc,
    createdAt: product.createdAt,
    updatedAt: product.updatedAt,
    variants: product.variants.map((v) => ({
      id: v.id,
      sku: v.sku,
      size: v.size,
      color: v.color,
      colorHex: v.colorHex,
      price: v.price,
      mrp: v.mrp,
      weightGrams: v.weightGrams,
      isActive: v.isActive,
      sortOrder: v.sortOrder,
      stock: v.inventory?.quantity ?? 0,
      lowStockAlert: v.inventory?.lowStockAlert ?? 5,
      inventoryId: v.inventory?.id ?? "",
    })),
    images: product.images.map((i) => ({
      id: i.id,
      url: i.url,
      storagePath: i.storagePath,
      alt: i.alt,
      isPrimary: i.isPrimary,
      sortOrder: i.sortOrder,
      variantId: i.variantId,
    })),
  };
}

export async function getAdminCategories(): Promise<AdminCategoryOption[]> {
  const result = await db
    .select({
      id: categories.id,
      name: categories.name,
      path: categories.path,
      parentId: categories.parentId,
      isActive: categories.isActive,
      sortOrder: categories.sortOrder,
      slug: categories.slug,
    })
    .from(categories)
    .orderBy(asc(categories.path));

  return result;
}

export async function getAdminBrands(): Promise<AdminBrandOption[]> {
  const result = await db
    .select({
      id: brands.id,
      name: brands.name,
      slug: brands.slug,
    })
    .from(brands)
    .where(eq(brands.isActive, true))
    .orderBy(asc(brands.name));

  return result;
}

export async function getAdminCatalogStats(): Promise<AdminCatalogStats> {
  const [prodStats] = await db
    .select({
      totalProducts: sql<number>`count(distinct ${products.id})::int`,
      activeProducts: sql<number>`count(distinct case when ${products.isActive} = true then ${products.id} end)::int`,
    })
    .from(products);

  const [varStats] = await db
    .select({
      totalVariants: sql<number>`count(*)::int`,
    })
    .from(productVariants);

  const [invStats] = await db
    .select({
      lowStockCount: sql<number>`count(case when ${inventory.quantity} <= ${inventory.lowStockAlert} and ${inventory.quantity} > 0 then 1 end)::int`,
      outOfStockCount: sql<number>`count(case when ${inventory.quantity} = 0 then 1 end)::int`,
    })
    .from(inventory);

  const [catStats] = await db
    .select({
      categoryCount: sql<number>`count(*)::int`,
    })
    .from(categories);

  return {
    totalProducts: prodStats?.totalProducts ?? 0,
    activeProducts: prodStats?.activeProducts ?? 0,
    totalVariants: varStats?.totalVariants ?? 0,
    lowStockCount: invStats?.lowStockCount ?? 0,
    outOfStockCount: invStats?.outOfStockCount ?? 0,
    categoryCount: catStats?.categoryCount ?? 0,
  };
}

function resolveImageVariantIds(
  images: AdminProductImageInput[],
  variantsWithIds: {
    resolvedId: string;
    color: string | null;
    isActive: boolean;
    sortOrder: number;
  }[]
): (string | null)[] {
  const validVariantIds = new Set(variantsWithIds.map((v) => v.resolvedId));
  // Prefer active variants first (by sortOrder) so storefront queries on active
  // variants find the linked cover and gallery images reliably.
  const orderedVariants = [...variantsWithIds].sort(
    (a, b) =>
      Number(b.isActive) - Number(a.isActive) || a.sortOrder - b.sortOrder
  );
  const colorToVariantId = new Map<string, string>();
  for (const v of orderedVariants) {
    const colorKey = v.color?.trim().toLowerCase();
    if (colorKey && !colorToVariantId.has(colorKey)) {
      colorToVariantId.set(colorKey, v.resolvedId);
    }
  }

  return images.map((img) => {
    const colorKey = img.variantColor?.trim().toLowerCase();
    if (colorKey) {
      const matched = colorToVariantId.get(colorKey);
      if (matched) return matched;
    }
    if (img.variantId && validVariantIds.has(img.variantId)) {
      return img.variantId;
    }
    return null;
  });
}

/**
 * Ensures each color group (by resolved variantId, or null for shared images)
 * has exactly one primary cover image so per-color storefront cards and
 * galleries always resolve a deterministic cover.
 */
function normalizeImagePrimaryFlags(
  images: AdminProductImageInput[],
  resolvedVariantIds: (string | null)[]
): boolean[] {
  const primaryFlags = images.map((img) => Boolean(img.isPrimary));
  const groups = new Map<string, number[]>();

  resolvedVariantIds.forEach((vid, idx) => {
    const key = vid ?? "__shared__";
    const indices = groups.get(key) ?? [];
    indices.push(idx);
    groups.set(key, indices);
  });

  for (const indices of groups.values()) {
    const firstPrimaryIdx = indices.find((idx) => primaryFlags[idx]);
    if (firstPrimaryIdx !== undefined) {
      for (const idx of indices) {
        primaryFlags[idx] = idx === firstPrimaryIdx;
      }
    } else if (indices.length > 0) {
      primaryFlags[indices[0]] = true;
    }
  }

  return primaryFlags;
}

function handleCatalogDbError(err: unknown): never {
  const pgErr = (
    err && typeof err === "object" && "cause" in err ? err.cause : err
  ) as { code?: string; constraint?: string; detail?: string } | undefined;

  if (pgErr?.code === "23505") {
    const constraint = pgErr.constraint ?? "";
    const detail = pgErr.detail ?? "";
    if (constraint.includes("slug") || detail.includes("(slug)")) {
      throw new ConflictError(
        "A product with this URL slug already exists. Please use a different slug."
      );
    }
    if (constraint.includes("sku") || detail.includes("(sku)")) {
      throw new ConflictError(
        "One or more variant SKUs already exist on another product. Please ensure all SKUs are unique."
      );
    }
    throw new ConflictError("Duplicate product or variant data.");
  }

  if (pgErr?.code === "23514") {
    throw new ValidationError(
      "Variant price cannot exceed MRP and stock quantities must be non-negative."
    );
  }

  if (pgErr?.code === "23503") {
    throw new ValidationError(
      "Invalid category, brand, or variant reference selected."
    );
  }

  throw err;
}

export async function createAdminProduct(
  input: AdminProductInput
): Promise<string> {
  try {
    return await db.transaction(async (tx) => {
      const category = await tx.query.categories.findFirst({
        where: eq(categories.id, input.categoryId),
      });
      if (!category) throw new ValidationError("Selected category not found");

      const productId = createId();

      await tx.insert(products).values({
        id: productId,
        name: input.name,
        slug: input.slug,
        description: input.description || null,
        categoryId: input.categoryId,
        categoryPath: category.path,
        brandId: input.brandId || null,
        hsnCode: input.hsnCode || null,
        attributes: input.attributes,
        tags: input.tags,
        isActive: input.isActive,
        isFeatured: input.isFeatured,
        metaTitle: input.metaTitle || null,
        metaDesc: input.metaDesc || null,
      });

      const variantsWithIds = (input.variants ?? []).map((v) => ({
        ...v,
        resolvedId: createId(),
      }));

      if (variantsWithIds.length > 0) {
        // Bulk insert all variants and inventory in 2 queries regardless of color/size count.
        await tx.insert(productVariants).values(
          variantsWithIds.map((v) => ({
            id: v.resolvedId,
            productId,
            sku: v.sku,
            size: v.size,
            color: v.color,
            colorHex: v.colorHex,
            price: v.price,
            mrp: v.mrp,
            weightGrams: v.weightGrams,
            isActive: v.isActive,
            sortOrder: v.sortOrder,
          }))
        );

        await tx.insert(inventory).values(
          variantsWithIds.map((v) => ({
            id: createId(),
            variantId: v.resolvedId,
            quantity: v.stock,
            reservedQuantity: 0,
            lowStockAlert: v.lowStockAlert,
          }))
        );
      }

      if (input.images && input.images.length > 0) {
        const resolvedImageVariantIds = resolveImageVariantIds(
          input.images,
          variantsWithIds
        );
        const normalizedPrimaryFlags = normalizeImagePrimaryFlags(
          input.images,
          resolvedImageVariantIds
        );

        await tx.insert(productImages).values(
          input.images.map((img, idx) => ({
            id: createId(),
            productId,
            url: img.url,
            storagePath: img.storagePath,
            alt: img.alt,
            isPrimary: normalizedPrimaryFlags[idx],
            sortOrder: img.sortOrder,
            variantId: resolvedImageVariantIds[idx],
          }))
        );
      }

      return productId;
    });
  } catch (err) {
    handleCatalogDbError(err);
  }
}

export async function updateAdminProduct(
  id: string,
  input: AdminProductInput
): Promise<void> {
  try {
    await db.transaction(async (tx) => {
      // 1. Resolve category (needed for categoryPath) - must be sequential.
      const category = await tx.query.categories.findFirst({
        where: eq(categories.id, input.categoryId),
      });
      if (!category) throw new ValidationError("Selected category not found");

      // 2. Update the product row.
      await tx
        .update(products)
        .set({
          name: input.name,
          slug: input.slug,
          description: input.description || null,
          categoryId: input.categoryId,
          categoryPath: category.path,
          brandId: input.brandId || null,
          hsnCode: input.hsnCode || null,
          attributes: input.attributes,
          tags: input.tags,
          isActive: input.isActive,
          isFeatured: input.isFeatured,
          metaTitle: input.metaTitle || null,
          metaDesc: input.metaDesc || null,
          updatedAt: new Date(),
        })
        .where(eq(products.id, id));

      // 3. Variants - delete orphans, then bulk-upsert in TWO queries total
      //    (one for product_variants, one for inventory) regardless of row count.
      let variantsWithIds: (AdminProductInput["variants"][number] & {
        resolvedId: string;
      })[] = [];

      if (input.variants && input.variants.length > 0) {
        const incomingVariantIds = input.variants
          .map((v) => v.id)
          .filter((vid): vid is string => !!vid);

        // Delete variants removed in the form. The cascade on product_variants ->
        // inventory means their inventory rows are deleted automatically.
        if (incomingVariantIds.length > 0) {
          await tx
            .delete(productVariants)
            .where(
              and(
                eq(productVariants.productId, id),
                notInArray(productVariants.id, incomingVariantIds)
              )
            );
        } else {
          await tx
            .delete(productVariants)
            .where(eq(productVariants.productId, id));
        }

        // Assign stable IDs to new variants so inventory and images can reference them.
        variantsWithIds = input.variants.map((v) => ({
          ...v,
          resolvedId: v.id ?? createId(),
        }));

        // Bulk upsert all variants - single INSERT ... ON CONFLICT DO UPDATE.
        await tx
          .insert(productVariants)
          .values(
            variantsWithIds.map((v) => ({
              id: v.resolvedId,
              productId: id,
              sku: v.sku,
              size: v.size,
              color: v.color,
              colorHex: v.colorHex,
              price: v.price,
              mrp: v.mrp,
              weightGrams: v.weightGrams,
              isActive: v.isActive,
              sortOrder: v.sortOrder,
            }))
          )
          .onConflictDoUpdate({
            target: productVariants.id,
            set: {
              sku: sql`excluded.sku`,
              size: sql`excluded.size`,
              color: sql`excluded.color`,
              colorHex: sql`excluded.color_hex`,
              price: sql`excluded.price`,
              mrp: sql`excluded.mrp`,
              weightGrams: sql`excluded.weight_grams`,
              isActive: sql`excluded.is_active`,
              sortOrder: sql`excluded.sort_order`,
            },
          });

        // Bulk upsert inventory - single INSERT ... ON CONFLICT DO UPDATE.
        // id is a dummy new CUID for new rows; existing rows match on variantId.
        await tx
          .insert(inventory)
          .values(
            variantsWithIds.map((v) => ({
              id: createId(),
              variantId: v.resolvedId,
              quantity: v.stock,
              reservedQuantity: 0,
              lowStockAlert: v.lowStockAlert,
            }))
          )
          .onConflictDoUpdate({
            target: inventory.variantId,
            set: {
              quantity: sql`excluded.quantity`,
              lowStockAlert: sql`excluded.low_stock_alert`,
            },
          });
      }

      // 4. Images - delete orphans, then bulk-upsert in ONE query.
      if (input.images && input.images.length > 0) {
        const incomingImageIds = input.images
          .map((img) => img.id)
          .filter((imgId): imgId is string => !!imgId);

        if (incomingImageIds.length > 0) {
          await tx
            .delete(productImages)
            .where(
              and(
                eq(productImages.productId, id),
                notInArray(productImages.id, incomingImageIds)
              )
            );
        } else {
          await tx.delete(productImages).where(eq(productImages.productId, id));
        }

        const resolvedImageVariantIds = resolveImageVariantIds(
          input.images,
          variantsWithIds
        );
        const normalizedPrimaryFlags = normalizeImagePrimaryFlags(
          input.images,
          resolvedImageVariantIds
        );

        // Bulk upsert all images - single INSERT ... ON CONFLICT DO UPDATE.
        await tx
          .insert(productImages)
          .values(
            input.images.map((img, idx) => ({
              id: img.id ?? createId(),
              productId: id,
              url: img.url,
              storagePath: img.storagePath,
              alt: img.alt,
              isPrimary: normalizedPrimaryFlags[idx],
              sortOrder: img.sortOrder,
              variantId: resolvedImageVariantIds[idx],
            }))
          )
          .onConflictDoUpdate({
            target: productImages.id,
            set: {
              url: sql`excluded.url`,
              storagePath: sql`excluded.storage_path`,
              alt: sql`excluded.alt`,
              isPrimary: sql`excluded.is_primary`,
              sortOrder: sql`excluded.sort_order`,
              variantId: sql`excluded.variant_id`,
            },
          });
      } else if (input.images && input.images.length === 0) {
        // Explicitly cleared all images.
        await tx.delete(productImages).where(eq(productImages.productId, id));
      }
    });
  } catch (err) {
    handleCatalogDbError(err);
  }
}
export async function toggleAdminProductStatus(
  id: string,
  field: "isActive" | "isFeatured",
  value: boolean
): Promise<void> {
  await db
    .update(products)
    .set({
      [field]: value,
      updatedAt: new Date(),
    })
    .where(eq(products.id, id));
}
