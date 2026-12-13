import { revalidatePath } from "next/cache";
import { NextResponse } from "next/server";

import { assertAdmin } from "@/lib/admin-auth";
import { ValidationError, withErrorHandling } from "@/lib/errors";

import { createAdminProduct, listAdminProducts } from "@/modules/admin/catalog";
import { adminProductBodySchema } from "@/modules/admin/catalog/schemas";

// Allow up to 60 s for creating products with many color/size variants and images.
export const maxDuration = 60;

export const GET = withErrorHandling(async (req) => {
  await assertAdmin();
  const { searchParams } = new URL(req.url);
  const search = searchParams.get("search") || undefined;
  const categoryId = searchParams.get("categoryId") || undefined;
  const stockStatus = searchParams.get("stockStatus") as
    | "all"
    | "in_stock"
    | "low_stock"
    | "out_of_stock"
    | undefined;

  let isActive: boolean | undefined;
  if (searchParams.has("isActive")) {
    isActive = searchParams.get("isActive") === "true";
  }

  const page = parseInt(searchParams.get("page") || "1");
  const limit = parseInt(searchParams.get("limit") || "20");

  const result = await listAdminProducts({
    search,
    categoryId,
    stockStatus,
    isActive,
    page,
    limit,
  });

  return NextResponse.json(result);
});

export const POST = withErrorHandling(async (req) => {
  await assertAdmin();

  const body = await req.json().catch(() => ({}));
  const result = adminProductBodySchema.safeParse(body);

  if (!result.success) {
    const msg = result.error.issues[0]?.message ?? "Invalid product data";
    throw new ValidationError(msg);
  }

  const id = await createAdminProduct(result.data);

  revalidatePath("/");
  revalidatePath("/products");
  revalidatePath(`/p/${result.data.slug}`);
  revalidatePath("/admin/products");

  return NextResponse.json({ id }, { status: 201 });
});
