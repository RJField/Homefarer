import { describe, expect, it } from 'vitest';
import {
  householdSlug, inviteIdFrom, inviteIdInPath, passwordStrength, stepFrom, suggestedHouseholdName, welcomeSteps,
} from '../src/lib/onboarding';

describe('welcome steps', () => {
  it('gives the owner the household setup, and everyone else only themselves and their device', () => {
    expect(welcomeSteps('owner')).toEqual(['you', 'household', 'rhythm', 'people', 'device']);
    expect(welcomeSteps('adult')).toEqual(['you', 'household', 'device']);
    expect(welcomeSteps('child')).toEqual(['you', 'household', 'device']);
    expect(welcomeSteps(null)).toEqual(['you', 'household', 'device']);
  });

  it("starts at the first step when the address names one the person doesn't have", () => {
    expect(stepFrom('people', welcomeSteps('adult'))).toBe('you');
    expect(stepFrom('people', welcomeSteps('owner'))).toBe('people');
    expect(stepFrom(undefined, welcomeSteps('owner'))).toBe('you');
  });
});

describe('pasted invites', () => {
  it('finds the id in a full link, a path, or on its own', () => {
    expect(inviteIdFrom('https://home.example.com/invite/AbC123xyz')).toBe('AbC123xyz');
    expect(inviteIdFrom('  http://localhost:3000/invite/abc_def-123/  ')).toBe('abc_def-123');
    expect(inviteIdFrom('/invite/abc12345?x=1')).toBe('abc12345');
    expect(inviteIdFrom('abc12345XYZ')).toBe('abc12345XYZ');
  });

  it("doesn't take words or other links for an invite", () => {
    expect(inviteIdFrom('')).toBeNull();
    expect(inviteIdFrom('hello there')).toBeNull();
    expect(inviteIdFrom('https://example.com/recipes/abc12345')).toBeNull();
    expect(inviteIdFrom('short')).toBeNull();
  });

  it("knows when sign-in is on its way to an invite", () => {
    expect(inviteIdInPath('/invite/abc123')).toBe('abc123');
    expect(inviteIdInPath('/lists/abc123')).toBeNull();
    expect(inviteIdInPath(undefined)).toBeNull();
  });
});

describe('a new household', () => {
  it('suggests a name from the person’s own', () => {
    expect(suggestedHouseholdName('Robin Field')).toBe('The Field household');
    expect(suggestedHouseholdName('Robin')).toBe("Robin's household");
    expect(suggestedHouseholdName('  ')).toBe('');
  });

  it('makes a readable, unique address name', () => {
    expect(householdSlug('The Field family!', () => 0.123456789)).toMatch(/^the-field-family-[a-z0-9]{1,6}$/);
    expect(householdSlug('🏡', () => 0.5)).toMatch(/^household-/);
  });
});

describe('password guidance', () => {
  it('counts down to the minimum, then grades without extra rules', () => {
    expect(passwordStrength('abc')).toEqual({ ok: false, label: '5 more characters to go' });
    expect(passwordStrength('abcdefgh').ok).toBe(true);
    expect(passwordStrength('abcdefgh').label).toMatch(/^Okay/);
    expect(passwordStrength('Abcdefg1').label).toBe('Good');
    expect(passwordStrength('correct horse battery').label).toBe('Strong');
  });
});
