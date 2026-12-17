import { createAccessControl } from "better-auth/plugins/access";
import { adminAc, defaultStatements, memberAc, ownerAc } from "better-auth/plugins/organization/access";

/**
 * Household roles, as in @homefarer/shared: the owner runs the household,
 * adults can invite and manage members, children can only take part.
 */
export const householdAc = createAccessControl(defaultStatements);

export const householdRoles = {
  owner: householdAc.newRole(ownerAc.statements),
  adult: householdAc.newRole(adminAc.statements),
  child: householdAc.newRole(memberAc.statements),
};
