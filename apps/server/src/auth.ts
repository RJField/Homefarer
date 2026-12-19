import { expo } from "@better-auth/expo";
import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { APIError } from "better-auth/api";
import { and, eq, gt, sql } from "drizzle-orm";
import { organization } from "better-auth/plugins";
import { passkey } from "@better-auth/passkey";
import { appleClientSecret } from "./auth-providers/apple";
import { seedBaseStaples } from "./base-staples";
import { db } from "./db";
import * as schema from "./db/schema";
import { env } from "./env";
import { invitationMail, mailEnabled, resetPasswordMail, sendMail } from "./mail";
import { householdAc, householdRoles } from "@homefarer/shared/household-roles";

/**
 * Sign-in and households. A household is a Better Auth organization; its
 * members have one of the roles in @homefarer/shared (owner, adult, child).
 *
 * Ways in: email and password (works with no outside service), passkeys, and
 * Google or Apple when the server is set up for them.
 */

const apple =
  env.APPLE_CLIENT_ID && env.APPLE_TEAM_ID && env.APPLE_KEY_ID && env.APPLE_PRIVATE_KEY
    ? {
        clientId: env.APPLE_CLIENT_ID,
        clientSecret: appleClientSecret({
          teamId: env.APPLE_TEAM_ID, keyId: env.APPLE_KEY_ID, clientId: env.APPLE_CLIENT_ID, privateKey: env.APPLE_PRIVATE_KEY,
        }),
        // Lets the iPhone app sign in natively with Apple's identity token.
        ...(env.APPLE_APP_BUNDLE_ID ? { appBundleIdentifier: env.APPLE_APP_BUNDLE_ID } : {}),
      }
    : null;

const google =
  env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET
    ? {
        clientId: env.GOOGLE_CLIENT_ID,
        clientSecret: env.GOOGLE_CLIENT_SECRET,
        // A refresh token is needed to keep the meal calendar in step.
        accessType: "offline" as const,
        prompt: "select_account consent" as const,
      }
    : null;

/** Which ways to sign in this server offers, for the sign-in screen. */
export const signInOptions = {
  password: true,
  passkey: true,
  google: Boolean(google),
  apple: Boolean(apple),
  sourceUrl: env.SOURCE_URL,
  get email() {
    return mailEnabled();
  },
};

/** A new server: nobody has an account yet, so the first person to sign up sets it up. */
export async function noAccountsYet(): Promise<boolean> {
  const [first] = await db.select({ id: schema.user.id }).from(schema.user).limit(1);
  return first === undefined;
}

/**
 * Whether someone with this email may make an account. With SIGN_UPS=invite
 * (the default) that's the first person on a new server, then only people
 * a household invited by this address. Applies to every way in: email and
 * password, Google, Apple.
 */
export async function maySignUp(email: string): Promise<boolean> {
  if (env.SIGN_UPS === "open") return true;
  if (await noAccountsYet()) return true;
  const [invited] = await db
    .select({ id: schema.invitation.id })
    .from(schema.invitation)
    .where(
      and(
        eq(sql`lower(${schema.invitation.email})`, email.toLowerCase()),
        eq(schema.invitation.status, "pending"),
        gt(schema.invitation.expiresAt, new Date()),
      ),
    )
    .limit(1);
  return invited !== undefined;
}

/**
 * One person belongs to one household, for now: the app shows one family's
 * lists, plan and chores, and many places read "the" household. So someone
 * already in a household can't start another or accept an invite to one.
 */
export const ONE_HOUSEHOLD_MESSAGE =
  "You're already in a household. The owner of that household has to remove you before you can join or start another.";

async function inAHousehold(userId: string): Promise<boolean> {
  const [row] = await db.select({ id: schema.member.id }).from(schema.member).where(eq(schema.member.userId, userId)).limit(1);
  return row !== undefined;
}

function oneHousehold(userId: string): Promise<void> {
  return inAHousehold(userId).then((already) => {
    if (already) throw new APIError("FORBIDDEN", { message: ONE_HOUSEHOLD_MESSAGE });
  });
}

const publicUrl = new URL(env.PUBLIC_URL);
export const auth = betterAuth({
  baseURL: env.PUBLIC_URL,
  secret: env.BETTER_AUTH_SECRET,
  // homefarer:// is the mobile app's own scheme (app.json).
  trustedOrigins: [env.PUBLIC_URL, "homefarer://", ...env.TRUSTED_ORIGINS, ...(apple ? ["https://appleid.apple.com"] : [])],
  database: drizzleAdapter(db, { provider: "pg", schema }),
  databaseHooks: {
    user: {
      create: {
        before: async (user) => {
          if (!(await maySignUp(user.email))) {
            throw new APIError("FORBIDDEN", {
              message: "This Homefarer is invite-only. Ask someone in your household to invite this email address.",
            });
          }
        },
      },
    },
  },
  emailAndPassword: {
    enabled: true,
    // Only offered when email is set up; the app hides "Forgot password?" otherwise.
    sendResetPassword: async ({ user, url }) => {
      await sendMail(resetPasswordMail({ to: user.email, name: user.name, url }));
    },
    resetPasswordTokenExpiresIn: 60 * 60,
    revokeSessionsOnPasswordReset: true,
  },
  account: {
    // Google tokens are stored encrypted with BETTER_AUTH_SECRET.
    encryptOAuthTokens: true,
    // A family member may keep their calendar on a different Google account than their sign-in.
    accountLinking: { allowDifferentEmails: true },
  },
  socialProviders: { ...(google ? { google } : {}), ...(apple ? { apple } : {}) },
  plugins: [
    expo(),
    passkey({
      // A passkey belongs to the server's address; it works on that site and its subdomains.
      rpID: publicUrl.hostname,
      rpName: "Homefarer",
      origin: [publicUrl.origin, ...env.TRUSTED_ORIGINS.filter((o) => o.startsWith("http"))],
    }),
    organization({
      ac: householdAc,
      roles: householdRoles,
      creatorRole: "owner",
      // One household per person (see ONE_HOUSEHOLD_MESSAGE).
      organizationHooks: {
        beforeCreateOrganization: async ({ user }) => {
          await oneHousehold(user.id);
        },
        // A new household starts with the common staples, so its first recipes ask about less.
        afterCreateOrganization: async ({ organization, user }) => {
          await seedBaseStaples(db, organization.id, user.id, null);
        },
        beforeAcceptInvitation: async ({ user }) => {
          await oneHousehold(user.id);
        },
        beforeAddMember: async ({ member }) => {
          await oneHousehold(member.userId);
        },
      },
      // Households are small; this is a sanity limit, not a product rule.
      membershipLimit: 20,
      invitationExpiresIn: 7 * 24 * 60 * 60,
      // When email is set up the invite is emailed too; the app always shows the link as well.
      sendInvitationEmail: async ({ id, email, role, organization, inviter }) => {
        await sendMail(
          invitationMail({
            to: email,
            inviterName: inviter.user.name,
            householdName: organization.name,
            role,
            url: `${env.PUBLIC_URL}/invite/${id}`,
          }),
        );
      },
    }),
  ],
});

export type Session = typeof auth.$Infer.Session;
