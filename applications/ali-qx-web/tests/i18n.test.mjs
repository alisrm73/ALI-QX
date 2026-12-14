import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, "..");
const read = (path) => readFile(resolve(root, path), "utf8");

test("the interface exposes a language control and semantic localization keys", async () => {
  const html = await read("index.html");
  assert.match(html, /id="languageToggle"/);
  assert.match(html, /<html lang="ar" dir="rtl">/);
  assert.ok((html.match(/data-i18n="/g) || []).length >= 50);
  assert.doesNotMatch(html, /<\/span> data-i18n=/);
});

test("every localized HTML key has an English translation", async () => {
  const [html, js] = await Promise.all([read("index.html"), read("src/app.js")]);
  const dictionary = js.match(/const translations = \{([\s\S]*?)\n\};/)?.[1];
  assert.ok(dictionary, "translation dictionary must exist");
  const keys = [...new Set([...html.matchAll(/data-i18n(?:-aria-label|-title)?="([^"]+)"/g)].map((match) => match[1]))];
  for (const key of keys) {
    assert.ok(dictionary.includes(JSON.stringify(key) + ":"), `missing English translation: ${key}`);
  }
});

test("language switching updates document language and direction and persists preference", async () => {
  const js = await read("src/app.js");
  assert.match(js, /document\.documentElement\.lang = selected/);
  assert.match(js, /document\.documentElement\.dir = selected === "ar" \? "rtl" : "ltr"/);
  assert.match(js, /localStorage\.setItem\("ali-qx-language", selected\)/);
  assert.match(js, /addEventListener\("click", \(\) => \{/);
});

test("LTR layout rules are present without adding external dependencies", async () => {
  const [html, css, js] = await Promise.all([read("index.html"), read("styles.css"), read("src/app.js")]);
  assert.match(css, /html\[dir="ltr"\]/);
  assert.match(css, /border-right:1px solid var\(--line\)/);
  assert.doesNotMatch(html + css + js, /cdnjs|unpkg\.com|fonts\.googleapis\.com/i);
});
