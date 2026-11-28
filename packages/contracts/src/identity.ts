import { z } from 'zod';

// ─── Auth ───────────────────────────────────────────────────────────────────
export const LoginInput = z.object({
  email: z.string().email(),
  password: z.string().min(1),
});
export type LoginInput = z.infer<typeof LoginInput>;

export const LoginResponse = z.object({
  token: z.string(),
  user: z.object({
    id: z.string(),
    email: z.string().email(),
    displayName: z.string(),
  }),
});
export type LoginResponse = z.infer<typeof LoginResponse>;

// ─── Role / user administration ("how much power per person") ────────────────
export const RoleSummary = z.object({
  id: z.string(),
  key: z.string(),
  name: z.string(),
});
export type RoleSummary = z.infer<typeof RoleSummary>;

export const UserRoleScopeSummary = z.object({
  scopeId: z.string(),
  userId: z.string(),
  email: z.string().email(),
  displayName: z.string(),
  isActive: z.boolean(),
  role: RoleSummary,
  grantedAt: z.string().datetime(),
  expiresAt: z.string().datetime().nullable(),
});
export type UserRoleScopeSummary = z.infer<typeof UserRoleScopeSummary>;

export const CreateUserInput = z.object({
  email: z.string().email(),
  displayName: z.string().min(1).max(200),
  password: z.string().min(8).max(200),
  roleId: z.string().cuid(),
});
export type CreateUserInput = z.infer<typeof CreateUserInput>;

export const GrantRoleScopeInput = z.object({
  roleId: z.string().cuid(),
});
export type GrantRoleScopeInput = z.infer<typeof GrantRoleScopeInput>;

export const UserSummary = z.object({
  id:          z.string(),
  email:       z.string().email(),
  displayName: z.string(),
  isActive:    z.boolean(),
  roles:       z.array(z.object({ key: z.string(), name: z.string() })),
});
export type UserSummary = z.infer<typeof UserSummary>;

export const CurrentUserResponse = z.object({
  id:          z.string(),
  email:       z.string().email(),
  displayName: z.string(),
  permissions: z.string().array(),
  facilityIds: z.string().array(),
  primaryRole: z.string(),
});
export type CurrentUserResponse = z.infer<typeof CurrentUserResponse>;
