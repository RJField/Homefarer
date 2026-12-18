import nodemailer, { type Transporter } from "nodemailer";
import { env } from "./env";

/**
 * Outgoing email, used only when SMTP_URL is set. Messages are plain text:
 * no tracking pixels, no remote images, nothing but the words and one link.
 */

export type Mail = { to: string; subject: string; text: string };

let transport: Transporter | null = env.SMTP_URL ? nodemailer.createTransport(env.SMTP_URL) : null;
export const mailFrom = env.MAIL_FROM ?? `Homefarer <no-reply@${new URL(env.PUBLIC_URL).hostname}>`;

export const mailEnabled = () => transport !== null;

/** For tests: swap in a transport that records instead of sending. null turns email off. */
export function useMailTransport(t: Transporter | null) {
  transport = t;
}

/**
 * Sends one email. A failure is logged and reported as false rather than
 * thrown, so an invite or reset still works through its link.
 */
export async function sendMail(mail: Mail): Promise<boolean> {
  if (!transport) return false;
  try {
    await transport.sendMail({ from: mailFrom, ...mail });
    return true;
  } catch (e) {
    // The address is personal data: log the failure, not the recipient.
    console.error("email not sent:", e instanceof Error ? e.message : e);
    return false;
  }
}

/** Sends one email, failing with the mail server's own error: for the server page's test. */
export async function sendMailOrThrow(mail: Mail): Promise<void> {
  if (!transport) throw new Error("Email is off");
  await transport.sendMail({ from: mailFrom, ...mail });
}

/** Keeps names people typed from breaking a subject line. */
const oneLine = (s: string) => s.replace(/[\r\n]+/g, " ").trim().slice(0, 80);

export function invitationMail(a: { to: string; inviterName: string; householdName: string; role: string; url: string }): Mail {
  const who = oneLine(a.inviterName) || "Someone";
  const household = oneLine(a.householdName);
  return {
    to: a.to,
    subject: `${who} invited you to ${household} on Homefarer`,
    text: [
      `${who} invited you to join ${household} on Homefarer as ${a.role === "child" ? "a child" : "an adult"}.`,
      "",
      "Homefarer is where your household keeps its shopping lists, recipes, meal plan and calendar. Anything you add stays private unless you share it.",
      "",
      `To join, sign in or create an account with this email address (${a.to}), then open:`,
      a.url,
      "",
      "The invitation lasts 7 days. If you weren't expecting it, you can ignore this email.",
    ].join("\n"),
  };
}

export function resetPasswordMail(a: { to: string; name: string; url: string }): Mail {
  return {
    to: a.to,
    subject: "Reset your Homefarer password",
    text: [
      `Hi ${oneLine(a.name) || "there"},`,
      "",
      "Someone asked to reset the password for this Homefarer account. To choose a new one, open:",
      a.url,
      "",
      "The link works once and lasts an hour. Resetting signs you out everywhere else.",
      "If you didn't ask for this, ignore this email; your password stays the same.",
    ].join("\n"),
  };
}
