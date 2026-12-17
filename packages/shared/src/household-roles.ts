import { createAccessControl } from "better-auth/plugins/access";
import { defaultStatements, memberAc, ownerAc } from "better-auth/plugins/organization/access";

/**
 * Household roles, as in @homefarer/shared. The owner is the one family
 * admin: only they change roles or remove people. Adults can invite;
 * children can only take part.
 */
export const householdAc = createAccessControl(defaultStatements);

export const householdRoles = {
  owner: householdAc.newRole(ownerAc.statements),
  adult: householdAc.newRole({
    organization: ["update"],
    invitation: ["create", "cancel"],
    member: ["create"],
    ac: ["read"],
  }),
  child: householdAc.newRole(memberAc.statements),
};
