import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { test } from "node:test";
import { NAV, ROUTES, SMALL_LINKS, TABS } from "@/config/nav";

const page = (path: string) => new URL(`../app${path === "/" ? "" : path}/page.tsx`, import.meta.url);

test("every route in the sitemap has a page", () => {
  for (const r of ROUTES) assert.ok(existsSync(page(r)), r);
});

test("menus and footer lead to pages of this site, and to sections that exist", () => {
  const home = readFileSync(page("/"), "utf8");
  const inHome = [...home.matchAll(/\[(?:"[^"]+"|`[^`]+`), "(\/[^"]*)"\]/g)].map((m) => m[1]);
  assert.ok(inHome.length >= 12);
  for (const href of [...NAV.flatMap((g) => g.items), ...SMALL_LINKS, ...TABS].map((i) => i.href as string).concat(inHome)) {
    const [path, id] = href.split("#");
    assert.ok(ROUTES.includes(path || "/"), href);
    if (id) assert.ok(readFileSync(page(path || "/"), "utf8").includes(`id="${id}"`), href);
  }
});

test("the header keeps its three menus with two, two and four rows", () => {
  assert.deepEqual(NAV.map((g) => [g.label, g.items.length]), [["Use it", 2], ["Build", 2], ["Good to know", 4]]);
});

test("a page has the same name in the menus and as its title", () => {
  for (const { href, label } of NAV.flatMap((g) => g.items)) {
    const [path, id] = href.split("#");
    const text = readFileSync(page(path || "/"), "utf8");
    if (id) assert.match(text, new RegExp(`<h2[^>]*>${label}`), href);
    else assert.ok(text.includes(`title="${label}"`) || text.includes(`<h1>${label}</h1>`), href);
    if (!id) assert.ok(text.includes(`title: \`${label} |`), href);
  }
});
