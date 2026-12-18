import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { precacheList } from "../src/web/precache";

describe("precacheList", () => {
  it("lists the built code and assets, not the page or anything else", () => {
    const root = mkdtempSync(join(tmpdir(), "web-"));
    mkdirSync(join(root, "_expo/static/js/web"), { recursive: true });
    mkdirSync(join(root, "assets/fonts"), { recursive: true });
    writeFileSync(join(root, "index.html"), "");
    writeFileSync(join(root, "push-sw.js"), "");
    writeFileSync(join(root, "_expo/static/js/web/entry-abc.js"), "");
    writeFileSync(join(root, "_expo/static/js/web/[id]-def.js"), "");
    writeFileSync(join(root, "_expo/static/js/web/entry-abc.js.map"), "");
    writeFileSync(join(root, "assets/fonts/a.123.ttf"), "");
    expect(precacheList(root)).toEqual([
      "/_expo/static/js/web/[id]-def.js",
      "/_expo/static/js/web/entry-abc.js",
      "/assets/fonts/a.123.ttf",
    ]);
  });

  it("is empty without a web build", () => {
    expect(precacheList(join(tmpdir(), "no-such-web-build"))).toEqual([]);
  });
});
