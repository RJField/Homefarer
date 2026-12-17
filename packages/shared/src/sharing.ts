/**
 * Private-by-default sharing rules, shared by the server (which enforces them)
 * and the app (which uses them to show or hide controls).
 *
 * Every shareable record carries an owner, an optional household and a
 * visibility. Nothing is visible to anyone but its owner unless the owner
 * chose otherwise.
 */

export const VISIBILITIES = ["private", "household", "members"] as const;
export type Visibility = (typeof VISIBILITIES)[number];

export const ROLES = ["owner", "adult", "child"] as const;
export type Role = (typeof ROLES)[number];

export interface Shareable {
  ownerId: string;
  householdId: string | null;
  visibility: Visibility;
  /** User ids picked by the owner. Only used when visibility is "members". */
  sharedWith?: readonly string[];
}

export interface Viewer {
  userId: string;
  /** The viewer's role in each household they belong to, by household id. */
  memberships: ReadonlyMap<string, Role>;
}

/** Whether the viewer may see the item at all. */
export function canView(viewer: Viewer, item: Shareable): boolean {
  if (item.ownerId === viewer.userId) return true;
  if (item.householdId === null) return false;
  if (!viewer.memberships.has(item.householdId)) return false;

  switch (item.visibility) {
    case "private":
      return false;
    case "household":
      return true;
    case "members":
      return item.sharedWith?.includes(viewer.userId) ?? false;
  }
}

/**
 * Whether the viewer may change the item's content (for example tick off or
 * add a list item). Anyone who can see a shared item can edit it, including
 * children: a shopping list everyone can add to is the point.
 */
export function canEdit(viewer: Viewer, item: Shareable): boolean {
  return canView(viewer, item);
}

/**
 * Whether the viewer may delete the item or change who it is shared with.
 * The owner always can; in a household, other adults and the household owner
 * can manage household-visible items. Children never can.
 */
export function canManage(viewer: Viewer, item: Shareable): boolean {
  if (item.ownerId === viewer.userId) return true;
  if (!canView(viewer, item) || item.householdId === null) return false;
  const role = viewer.memberships.get(item.householdId);
  return item.visibility === "household" && (role === "owner" || role === "adult");
}
