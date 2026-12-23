import { describe, expect, it } from 'vitest';
import { checkServer, connectLink, needsHttps, parseServerAddress } from '../src/lib/server-address';

describe('the server address someone types, pastes or scans', () => {
  it('takes a bare host, assuming https, and keeps only the origin', () => {
    expect(parseServerAddress('home.example.com')).toEqual({ origin: 'https://home.example.com' });
    expect(parseServerAddress('  https://home.example.com/lists  ')).toEqual({ origin: 'https://home.example.com' });
    expect(parseServerAddress('http://192.168.1.20:3000/')).toEqual({ origin: 'http://192.168.1.20:3000' });
  });

  it('takes an invite link, remembering the invite', () => {
    expect(parseServerAddress('https://home.example.com/invite/abc123')).toEqual({ origin: 'https://home.example.com', inviteId: 'abc123' });
  });

  it('takes the link a QR code opens', () => {
    const link = connectLink('https://home.example.com', 'abc123');
    expect(link).toBe('homefarer://connect?server=https%3A%2F%2Fhome.example.com&invite=abc123');
    expect(parseServerAddress(link)).toEqual({ origin: 'https://home.example.com', inviteId: 'abc123' });
    expect(parseServerAddress(connectLink('https://home.example.com'))).toEqual({ origin: 'https://home.example.com' });
  });

  it("refuses what isn't an address", () => {
    expect(parseServerAddress('')).toBeNull();
    expect(parseServerAddress('hello')).toBeNull();
    expect(parseServerAddress('ftp://home.example.com')).toBeNull();
    expect(parseServerAddress('homefarer://connect')).toBeNull();
  });

  it('wants https, apart from this network', () => {
    expect(needsHttps('https://home.example.com')).toBe(false);
    expect(needsHttps('http://192.168.1.20:3000')).toBe(false);
    expect(needsHttps('http://nas.local')).toBe(false);
    expect(needsHttps('http://home.example.com')).toBe(true);
    // Names that only look like an address on this network.
    expect(needsHttps('http://10.example.com')).toBe(true);
    expect(needsHttps('http://192.168.1.20.example.com')).toBe(true);
    expect(needsHttps('http://172.32.0.1')).toBe(true);
  });
});

describe('checking a server before moving to it', () => {
  const answer = (status: number, body: unknown) => async () => new Response(JSON.stringify(body), { status });

  it('accepts a Homefarer', async () => {
    expect(await checkServer('https://home.example.com', answer(200, { app: 'homefarer', version: '0.2.0' }))).toEqual({ ok: true, version: '0.2.0' });
  });

  it("says when it isn't one", async () => {
    const result = await checkServer('https://example.com', answer(404, { error: 'Not found' }));
    expect(result).toMatchObject({ ok: false, message: expect.stringContaining("isn't a Homefarer server") });
  });

  it('never contacts a server elsewhere over plain http', async () => {
    let asked = false;
    const listening = async () => {
      asked = true;
      return new Response(JSON.stringify({ app: 'homefarer', version: '0.2.0' }));
    };
    expect(await checkServer('http://home.example.com', listening)).toMatchObject({ ok: false, message: expect.stringContaining('over https') });
    expect(asked).toBe(false);
    expect(await checkServer('http://192.168.1.20:3000', listening)).toEqual({ ok: true, version: '0.2.0' });
  });

  it("says when it can't be reached", async () => {
    const down = async () => {
      throw new TypeError('Network request failed');
    };
    expect(await checkServer('https://home.example.com', down)).toMatchObject({ ok: false, message: expect.stringContaining('Check the address') });
  });
});
