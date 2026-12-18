import { createAccessControl } from "better-auth/plugins/access";
import { defaultStatements, memberAc, ownerAc } from "better-auth/plugins/organization/access";

/**
 * Household roles, as in @homefarer/shared. The owner is the one family
 * admin: only they invite, change roles, remove people or change the
 * household. Adults and children take part.
 */
export const householdAc = createAccessControl(defaultStatements);

export const householdRoles = {
  owner: householdAc.newRole(ownerAc.statements),
  adult: householdAc.newRole(memberAc.statements),
  child: householdAc.newRole(memberAc.statements),
};
