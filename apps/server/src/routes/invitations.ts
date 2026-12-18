import type { InvitationPreview, WaitingInvitation } from "@homefarer/shared";
import { and, eq, gt, sql } from "drizzle-orm";
import { Hono } from "hono";
import { asRole } from "../access";
import type { AppEnv } from "../app";
import { systemDb } from "../db/request";
import { invitation, organization, user } from "../db/schema";

/** "robin@example.com" → "r•••@example.com". Enough to tell which address, not enough to learn it. */
export function maskEmail(email: string): string {
  const at = email.lastIndexOf("@");
  if (at <= 0) return "•••";
  return `${email[0]}•••${email.slice(at)}`;
}

/**
 * What an invite link shows on the sign-up screen, before the person has an
 * account: the household, who invited them and as what, and a hint of the
 * address to sign up with. The invite's id is the secret (it's only in the
 * link that was sent), so nothing here can be listed or guessed. Read as the
 * server: there is no signed-in person yet.
 */
export const publicInvitations = new Hono().get("/:id", async (c) => {
  const [row] = await systemDb
    .select({
      email: invitation.email,
      role: invitation.role,
      status: invitation.status,
      expiresAt: invitation.expiresAt,
      householdName: organization.name,
      inviterName: user.name,
    })
    .from(invitation)
    .innerJoin(organization, eq(organization.id, invitation.organizationId))
    .innerJoin(user, eq(user.id, invitation.inviterId))
    .where(eq(invitation.id, c.req.param("id")));
  if (!row) return c.json({ error: "This invite doesn't exist. Ask for a new one." }, 404);
  const status: InvitationPreview["status"] =
    row.status !== "pending" ? "used" : row.expiresAt.getTime() <= Date.now() ? "expired" : "pending";
  const preview: InvitationPreview = {
    householdName: row.householdName,
    inviterName: row.inviterName,
    role: asRole(row.role ?? "adult"),
    emailHint: maskEmail(row.email),
    status,
  };
  c.header("Cache-Control", "no-store");
  return c.json(preview);
});

/**
 * Invites waiting for the signed-in person, so the welcome screen can offer
 * them without the link. Only for a verified address (Google or Apple sign-in):
 * anyone can type someone else's address into a sign-up form, and the link
 * stays the proof for everyone else.
 */
export const myInvitations = new Hono<AppEnv>().get("/", async (c) => {
  const { viewer } = c.var;
  const [self] = await systemDb
    .select({ email: user.email, verified: user.emailVerified })
    .from(user)
    .where(eq(user.id, viewer.userId));
  if (!self?.verified) return c.json({ emailVerified: false, invitations: [] as WaitingInvitation[] });
  const rows = await systemDb
    .select({
      id: invitation.id,
      role: invitation.role,
      expiresAt: invitation.expiresAt,
      organizationId: invitation.organizationId,
      householdName: organization.name,
      inviterName: user.name,
    })
    .from(invitation)
    .innerJoin(organization, eq(organization.id, invitation.organizationId))
    .innerJoin(user, eq(user.id, invitation.inviterId))
    .where(
      and(
        eq(sql`lower(${invitation.email})`, self.email.toLowerCase()),
        eq(invitation.status, "pending"),
        gt(invitation.expiresAt, new Date()),
      ),
    )
    .orderBy(invitation.createdAt);
  const invitations: WaitingInvitation[] = rows
    // Households they're already in don't need another invite.
    .filter((r) => !viewer.memberships.has(r.organizationId))
    .map((r) => ({
      id: r.id,
      householdName: r.householdName,
      inviterName: r.inviterName,
      role: asRole(r.role ?? "adult"),
      expiresAt: r.expiresAt.toISOString(),
    }));
  return c.json({ emailVerified: true, invitations });
});
