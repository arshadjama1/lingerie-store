import { revalidatePath } from "next/cache";
import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";

import { assertAdmin } from "@/lib/admin-auth";
import {
  NotFoundError,
  ValidationError,
  withErrorHandling,
} from "@/lib/errors";

import {
  getAdminProductById,
  updateAdminProduct,
} from "@/modules/admin/catalog";
import { adminProductBodySchema } from "@/modules/admin/catalog/schemas";

// Allow up to 60 s for the product update transaction on slow connections.
// The default serverless limit (10 s) is too short for products with many
// variants/images accumulated over repeated saves.
export const maxDuration = 60;

export const GET = withErrorHandling(async (_req: Request, ctx?: unknown) => {
  await assertAdmin();
  const params = (ctx as { params: Promise<{ id: string }> })?.params;
  const { id } = await params;

  const product = await getAdminProductById(id);
  if (!product) throw new NotFoundError("Product");

  return NextResponse.json(product);
});

export const PUT = withErrorHandling(async (req: Request, ctx?: unknown) => {
  await assertAdmin();
  const params = (ctx as { params: Promise<{ id: string }> })?.params;
  const { id } = await params;

  const body = await (req as NextRequest).json().catch(() => ({}));
  const result = adminProductBodySchema.safeParse(body);

  if (!result.success) {
    const msg = result.error.issues[0]?.message ?? "Invalid product data";
    throw new ValidationError(msg);
  }

  await updateAdminProduct(id, result.data);

  revalidatePath("/");
  revalidatePath("/products");
  revalidatePath(`/products/${result.data.slug}`);
  revalidatePath(`/p/${result.data.slug}`);
  revalidatePath("/admin/products");

  return NextResponse.json({ success: true });
});
