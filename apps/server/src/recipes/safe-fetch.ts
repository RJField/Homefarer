import { lookup } from "node:dns";
import { BlockList, isIP } from "node:net";
import { Agent, fetch } from "undici";

/**
 * Fetches a page someone pasted a link to, without letting that link reach
 * the server's own network: localhost, the home LAN, cloud metadata
 * addresses and the like are refused. The address is checked when the
 * connection is made, so a DNS answer that changes between check and use
 * (DNS rebinding) is caught too. Redirects are followed by hand and each
 * hop goes through the same check.
 */

const blocked = new BlockList();
for (const [net, prefix] of [
  ["0.0.0.0", 8], ["10.0.0.0", 8], ["100.64.0.0", 10], ["127.0.0.0", 8], ["169.254.0.0", 16],
  ["172.16.0.0", 12], ["192.0.0.0", 24], ["192.0.2.0", 24], ["192.168.0.0", 16], ["198.18.0.0", 15],
  ["198.51.100.0", 24], ["203.0.113.0", 24], ["224.0.0.0", 4], ["240.0.0.0", 4],
] as const) {
  blocked.addSubnet(net, prefix, "ipv4");
}
for (const [net, prefix] of [
  ["::", 128], ["::1", 128], ["64:ff9b::", 96], ["100::", 64], ["2001:db8::", 32],
  ["fc00::", 7], ["fe80::", 10], ["ff00::", 8],
] as const) {
  blocked.addSubnet(net, prefix, "ipv6");
}

export function isPublicAddress(address: string): boolean {
  // IPv4 written inside IPv6 ("::ffff:127.0.0.1") is judged as the IPv4 address.
  const mapped = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/i.exec(address);
  if (mapped) return isPublicAddress(mapped[1]!);
  if (/^::ffff:/i.test(address)) return false;
  const family = isIP(address);
  if (family === 0) return false;
  return !blocked.check(address, family === 4 ? "ipv4" : "ipv6");
}

export class FetchRefused extends Error {}

const agent = new Agent({
  connect: {
    lookup: (hostname, options, callback) => {
      lookup(hostname, { ...options, all: true }, (err, addresses) => {
        if (err) return callback(err, [] as never, 0 as never);
        const list = addresses as { address: string; family: number }[];
        const bad = list.find((a) => !isPublicAddress(a.address));
        if (bad) return callback(new FetchRefused("That address is not on the public internet"), [] as never, 0 as never);
        if (options.all) return callback(null, list as never, 0 as never);
        return callback(null, list[0]!.address as never, list[0]!.family as never);
      });
    },
  },
  headersTimeout: 10_000,
  bodyTimeout: 10_000,
});

const MAX_BYTES = 5 * 1024 * 1024;

export async function safeFetchText(rawUrl: string, accept = "text/html"): Promise<{ url: string; text: string }> {
  let url = new URL(rawUrl);
  for (let hop = 0; hop < 5; hop++) {
    if (url.protocol !== "https:" && url.protocol !== "http:") throw new FetchRefused("Only web links can be imported");
    if (url.username || url.password) throw new FetchRefused("Links with a password can't be imported");
    if (isIP(url.hostname.replace(/^\[|\]$/g, "")) && !isPublicAddress(url.hostname.replace(/^\[|\]$/g, ""))) {
      throw new FetchRefused("That address is not on the public internet");
    }

    const res = await fetch(url, {
      dispatcher: agent,
      redirect: "manual",
      headers: { accept, "user-agent": "Homefarer recipe import (+self-hosted)" },
      signal: AbortSignal.timeout(15_000),
    });

    if (res.status >= 300 && res.status < 400) {
      const next = res.headers.get("location");
      await res.body?.cancel();
      if (!next) throw new FetchRefused("The page redirected nowhere");
      url = new URL(next, url);
      continue;
    }
    if (!res.ok) throw new FetchRefused(`The page answered with an error (${res.status})`);

    const reader = res.body?.getReader();
    const chunks: Uint8Array[] = [];
    let size = 0;
    while (reader) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > MAX_BYTES) {
        await reader.cancel();
        throw new FetchRefused("The page is too large to import");
      }
      chunks.push(value);
    }
    return { url: url.toString(), text: Buffer.concat(chunks).toString("utf8") };
  }
  throw new FetchRefused("Too many redirects");
}
