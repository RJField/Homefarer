import { describe, expect, it } from 'vitest';
import { addressProblem } from '../src/lib/address';

// Passkeys, cookies and notifications only work at PUBLIC_URL, over https.
describe('the address the app is open at', () => {
  it('is fine at the configured address, and on this computer without https', () => {
    expect(addressProblem('https://home.example.com/lists', 'https://home.example.com')).toBeNull();
    expect(addressProblem('http://localhost:3000/', 'http://localhost:3000')).toBeNull();
  });

  it('points to the configured address from any other', () => {
    expect(addressProblem('http://192.168.1.20:3000/', 'https://home.example.com')).toEqual({
      kind: 'elsewhere',
      origin: 'https://home.example.com',
    });
    expect(addressProblem('http://home.example.com/', 'https://home.example.com')?.kind).toBe('elsewhere');
  });

  it('warns about http on the network even when it is the configured address', () => {
    expect(addressProblem('http://192.168.1.20:3000/', 'http://192.168.1.20:3000')).toEqual({
      kind: 'no-https',
      origin: 'http://192.168.1.20:3000',
    });
  });

  it('says nothing when the server does not say its address', () => {
    expect(addressProblem('https://home.example.com/', undefined)).toBeNull();
  });
});
