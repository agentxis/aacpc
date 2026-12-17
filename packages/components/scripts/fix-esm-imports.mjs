import { existsSync } from "node:fs";
import { readdir, readFile, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";

const root = resolve("dist");

async function* walk(dir) {
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    const path = resolve(dir, entry.name);
    if (entry.isDirectory()) yield* walk(path);
    else if (entry.name.endsWith(".js") || entry.name.endsWith(".d.ts")) yield path;
  }
}

const specifier = /(\bfrom\s*|\bimport\s*\(\s*)(["'])(\.{1,2}\/[^"']+)(\2)/g;

for await (const file of walk(root)) {
  const source = await readFile(file, "utf8");
  const next = source.replace(specifier, (match, prefix, quote, value, endQuote) => {
    if (/\.(js|mjs|cjs|json|css|d\.ts)$/.test(value)) return match;
    const base = resolve(dirname(file), value);
    if (existsSync(base + ".js")) return prefix + quote + value + ".js" + endQuote;
    if (existsSync(base + "/index.js")) return prefix + quote + value.replace(/\/$/, "") + "/index.js" + endQuote;
    return match;
  });
  if (next !== source) await writeFile(file, next);
}
