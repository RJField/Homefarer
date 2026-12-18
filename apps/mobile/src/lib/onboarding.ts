import type { Role } from '@homefarer/shared';

/**
 * The welcome flow's steps, in order. Everyone sets up themselves, their
 * household (made or joined) and this device. Only the owner of a household
 * they just made gets its rhythm (meals, planning cycle, chores, AI) and its
 * people: everyone else joined one that's already set up.
 */
export type WelcomeStep = 'you' | 'household' | 'rhythm' | 'people' | 'device';

export const STEP_TITLE: Record<WelcomeStep, string> = {
  you: 'You',
  household: 'Your household',
  rhythm: 'How you eat',
  people: 'Who lives here',
  device: 'This device',
};

export function welcomeSteps(role: Role | null): WelcomeStep[] {
  return role === 'owner' ? ['you', 'household', 'rhythm', 'people', 'device'] : ['you', 'household', 'device'];
}

/** A step named in the address, if it's one this person has; otherwise the first. */
export function stepFrom(param: string | undefined, steps: WelcomeStep[]): WelcomeStep {
  return steps.find((s) => s === param) ?? steps[0]!;
}

/**
 * The invite id in whatever someone pasted: the whole link
 * (https://home.example.com/invite/abc123), a path (/invite/abc123), or the
 * id on its own. Null when it doesn't look like any of those.
 */
export function inviteIdFrom(text: string): string | null {
  const t = text.trim();
  if (!t) return null;
  const inLink = /\/invite\/([A-Za-z0-9_-]+)\/?(?:[?#].*)?$/.exec(t);
  if (inLink) return inLink[1]!;
  return /^[A-Za-z0-9_-]{8,}$/.test(t) ? t : null;
}

/** The invite id when an address inside the app is an invite page, such as sign-in's `next`. */
export function inviteIdInPath(path: string | undefined): string | null {
  if (!path) return null;
  const m = /^\/invite\/([A-Za-z0-9_-]+)$/.exec(path);
  return m ? m[1]! : null;
}

/** A household's address name: readable, and unique with a random ending. */
export function householdSlug(name: string, random: () => number = Math.random): string {
  const base = name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'household';
  return `${base}-${random().toString(36).slice(2, 8)}`;
}

/** A name for the household to start from, out of the person's own name: "Robin Field" → "The Field household". */
export function suggestedHouseholdName(personName: string): string {
  const parts = personName.trim().split(/\s+/).filter(Boolean);
  if (parts.length >= 2) return `The ${parts[parts.length - 1]} household`;
  if (parts.length === 1) return `${parts[0]}'s household`;
  return '';
}

// The household's admin is "owner" underneath, but to the family they're an adult like any other.
export const ROLE_NAME: Record<Role, string> = { owner: 'an adult', adult: 'an adult', child: 'a child' };

/** The words for someone's role in the household. The admin is shown as an adult too. */
export const ROLE_LABEL: Record<Role, string> = { owner: 'Adult', adult: 'Adult', child: 'Child' };

/**
 * Who looks after the household's settings, by name: the one adult who runs it.
 * Starts a sentence, e.g. `${settingsKeeper(household)} can change this.`
 */
export function settingsKeeper(household: { members: { name: string; role: Role }[] } | undefined): string {
  return household?.members.find((m) => m.role === 'owner')?.name || 'The adult who runs the household';
}

/** How much a password has going for it: just enough guidance, no rules beyond the 8-character minimum. */
export function passwordStrength(password: string): { ok: boolean; label: string } {
  if (password.length < 8) return { ok: false, label: `${Math.max(0, 8 - password.length)} more characters to go` };
  const kinds = [/[a-z]/, /[A-Z]/, /[0-9]/, /[^A-Za-z0-9]/].filter((r) => r.test(password)).length;
  if (password.length >= 16 || (password.length >= 12 && kinds >= 3)) return { ok: true, label: 'Strong' };
  if (password.length >= 12 || kinds >= 3) return { ok: true, label: 'Good' };
  return { ok: true, label: 'Okay. Longer is stronger: a few words make a good one' };
}
