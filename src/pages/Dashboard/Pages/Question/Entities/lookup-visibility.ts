import { useUser } from "@/lib/Auth";
import { ROLES } from "@/lib/authorization";

/**
 * Visibility rules for the shared question lookups (category / difficulty / language).
 *
 * An "Unspecified" row may exist in a lookup: Development databases seeded before 2026-12-12 have
 * one in each, and an admin can make one. Nothing assigns it — the starter catalogue seeded since
 * (ADR 0052) has none — and it is not a meaningful choice for end users, so only catalog admins
 * see and can pick it; everyone else is never offered it, and the server refuses a quiz or a
 * question filed under it where that matters.
 */

/** Display name of the seeded system default, matched case-insensitively. */
export const UNSPECIFIED_LOOKUP_LABEL = "Unspecified";

/**
 * True when `label` is the seeded "Unspecified" lookup. Matched by name (not a hard-coded id)
 * so it stays correct regardless of row ordering across environments.
 */
export const isUnspecifiedLookup = (label: string | null | undefined): boolean =>
  label?.trim().toLowerCase() === UNSPECIFIED_LOOKUP_LABEL.toLowerCase();

/**
 * Whether the current user may pick the "Unspecified" lookup. Only catalog admins can;
 * normal users get a list with it filtered out. Non-admins (and unauthenticated states)
 * return false.
 */
export const useCanSelectUnspecifiedLookup = (): boolean => {
  const user = useUser();
  const roles = user.data?.roles ?? [];
  return roles.includes(ROLES.Admin) || roles.includes(ROLES.SuperAdmin);
};
