import type { PermissionCode } from "@/config/permissions";
import { getCurrentUser } from "@/domain/auth/auth.service";
import { assertPermission, type AuthUser } from "@/domain/auth/rbac";

/** Текущий пользователь с проверкой права; без входа или права — ForbiddenError (403). */
export async function requireUser(permission: PermissionCode): Promise<AuthUser> {
  const user = await getCurrentUser();
  assertPermission(user, permission);
  return user!;
}
