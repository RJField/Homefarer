import { expo } from "@better-auth/expo";
import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { organization } from "better-auth/plugins";
import { passkey } from "@better-auth/passkey";
import { appleClientSecret } from "./auth-providers/apple";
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

const publicUrl = new URL(env.PUBLIC_URL);
export const auth = betterAuth({
  baseURL: env.PUBLIC_URL,
  secret: env.BETTER_AUTH_SECRET,
  // homefarer:// is the mobile app's own scheme (app.json).
  trustedOrigins: [env.PUBLIC_URL, "homefarer://", ...env.TRUSTED_ORIGINS, ...(apple ? ["https://appleid.apple.com"] : [])],
  database: drizzleAdapter(db, { provider: "pg", schema }),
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
