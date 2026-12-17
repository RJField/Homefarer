import { expo } from "@better-auth/expo";
import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { organization } from "better-auth/plugins";
import { db } from "./db";
import * as schema from "./db/schema";
import { env } from "./env";
import { householdAc, householdRoles } from "@homefarer/shared/household-roles";

/**
 * Sign-in and households. A household is a Better Auth organization; its
 * members have one of the roles in @homefarer/shared (owner, adult, child).
 *
 * Email + password is on for the first phase so the app can be tried without
 * any outside service. Passkeys, magic links and Sign in with Apple come next.
 */
export const auth = betterAuth({
  baseURL: env.PUBLIC_URL,
  secret: env.BETTER_AUTH_SECRET,
  // homefarer:// is the mobile app's own scheme (app.json).
  trustedOrigins: [env.PUBLIC_URL, "homefarer://", ...env.TRUSTED_ORIGINS],
  database: drizzleAdapter(db, { provider: "pg", schema }),
  emailAndPassword: { enabled: true },
  socialProviders:
    env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET
      ? { google: { clientId: env.GOOGLE_CLIENT_ID, clientSecret: env.GOOGLE_CLIENT_SECRET } }
      : {},
  plugins: [
    expo(),
    organization({
      ac: householdAc,
      roles: householdRoles,
      creatorRole: "owner",
      // Households are small; this is a sanity limit, not a product rule.
      membershipLimit: 20,
      // No email is sent yet: the app shows an invite link to pass on.
      invitationExpiresIn: 7 * 24 * 60 * 60,
    }),
  ],
});

export type Session = typeof auth.$Infer.Session;
