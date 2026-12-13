import { db, profiles } from "@/db";
import { eq } from "drizzle-orm";
import "server-only";

import { ForbiddenError, UnauthorizedError } from "@/lib/errors";
import { createClient } from "@/lib/supabase/server";

/**
 * Asserts that the current request is made by an active, authenticated admin or
 * staff user. Mirrors proxy.ts profile lookup (id -> email -> phone fallback)
 * so staff accounts permitted into /admin/* are authorized consistently on API
 * mutations as well.
 *
 * @returns The authenticated Supabase user object.
 */
export async function assertAdmin() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) throw new UnauthorizedError();

  let [profile] = await db
    .select({ role: profiles.role, isActive: profiles.isActive })
    .from(profiles)
    .where(eq(profiles.id, user.id))
    .limit(1);

  if (!profile && user.email) {
    [profile] = await db
      .select({ role: profiles.role, isActive: profiles.isActive })
      .from(profiles)
      .where(eq(profiles.email, user.email))
      .limit(1);
  }

  if (!profile && user.phone) {
    [profile] = await db
      .select({ role: profiles.role, isActive: profiles.isActive })
      .from(profiles)
      .where(eq(profiles.phone, user.phone))
      .limit(1);
  }

  if (!profile || !["admin", "staff"].includes(profile.role)) {
    throw new ForbiddenError();
  }

  if (!profile.isActive) {
    throw new ForbiddenError(
      "Your administrative account has been deactivated."
    );
  }

  return user;
}
