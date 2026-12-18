import { readdirSync, statSync } from "node:fs";
import { join, relative, sep } from "node:path";

/** Folders of the exported web app whose files carry a hash in their name and never change. */
const BUILT = ["_expo", "assets"];

/**
 * Every built file of the web app, as paths from the site root. The service
 * worker stores them so the app opens offline on any screen, including ones
 * not visited yet (each screen's code is its own file).
 */
export function precacheList(webRoot: string): string[] {
  const files: string[] = [];
  const walk = (dir: string) => {
    let names: string[];
    try {
      names = readdirSync(dir);
    } catch {
      return;
    }
    for (const name of names) {
      const full = join(dir, name);
      if (statSync(full).isDirectory()) walk(full);
      else if (!name.endsWith(".map")) files.push("/" + relative(webRoot, full).split(sep).join("/"));
    }
  };
  for (const folder of BUILT) walk(join(webRoot, folder));
  return files.sort();
}
