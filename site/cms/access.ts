export const staffRoles = [
  'administrator', 'editor_in_chief', 'editor', 'journalist', 'moderator', 'advertising_manager',
] as const;

export type StaffRole = (typeof staffRoles)[number];
export type Principal = { id: string | number; collection?: string; role?: string };

export function getStaff(user: unknown): Principal | null {
  if (!user || typeof user !== 'object') return null;
  const actor = user as Principal;
  if (actor.collection !== 'staff-users' || !staffRoles.includes(actor.role as StaffRole)) return null;
  return actor;
}

export const hasRole = (user: unknown, ...roles: StaffRole[]): boolean => {
  const actor = getStaff(user);
  return Boolean(actor && roles.includes(actor.role as StaffRole));
};
export const isStaff = (user: unknown): boolean => Boolean(getStaff(user));
export const editorial = (user: unknown): boolean =>
  hasRole(user, 'administrator', 'editor_in_chief', 'editor', 'journalist');
export const canPublish = (user: unknown): boolean =>
  hasRole(user, 'administrator', 'editor_in_chief');
export const canReview = (user: unknown): boolean =>
  hasRole(user, 'administrator', 'editor_in_chief', 'editor');

// Delegated newsroom management never grants privileged roles.
export const canManageEditorialTeam = (user: unknown): boolean => hasRole(user, 'administrator', 'editor_in_chief');
export const canAssignStaffRole = (user: unknown, role: unknown): boolean => staffRoles.includes(role as StaffRole) && (hasRole(user, 'administrator') || (hasRole(user, 'editor_in_chief') && ['editor', 'journalist'].includes(String(role))));
export const canPublishArticles = (user: unknown): boolean => canReview(user);

/** Account removal is limited to staff each manager is authorized to manage.
 * Administrator accounts and the acting account cannot be deleted. */
export function deletableStaffRoles(user: unknown): StaffRole[] {
  if (hasRole(user, 'administrator')) return staffRoles.filter(role => role !== 'administrator');
  if (hasRole(user, 'editor_in_chief')) return ['editor', 'journalist'];
  return [];
}
export function staffDeletionScope(user: unknown) {
  const actor = getStaff(user);
  const roles = deletableStaffRoles(user);
  if (!actor || !roles.length) return false as const;
  return { and: [{ id: { not_equals: actor.id } }, { role: { in: roles } }] };
}
export function canDeleteStaffAccount(user: unknown, target: {id: string | number; role?: unknown}): boolean {
  const actor = getStaff(user);
  return Boolean(actor && String(actor.id) !== String(target.id)
    && deletableStaffRoles(user).includes(target.role as StaffRole));
}
