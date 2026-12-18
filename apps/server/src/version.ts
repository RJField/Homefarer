import { readFileSync } from "node:fs";

/**
 * This server's version: the release it was built from (the Docker image
 * sets HOMEFARER_VERSION), or the package version plus "-dev" when run from
 * a checkout.
 */
function readVersion(): string {
  const released = process.env.HOMEFARER_VERSION?.trim();
  if (released) return released;
  try {
    const pkg = JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8")) as { version?: string };
    return `${pkg.version ?? "0.0.0"}-dev`;
  } catch {
    return "dev";
  }
}

export const serverVersion = readVersion();
