#!/usr/bin/env node
// Lists what two evidence folders share, and what only the second one has that matters. It finds leads for a person to judge; it doesn't say who copied whom.
//   node compare.mjs ./evidence/ours ./evidence/theirs

import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";

const [ours, theirs, ...more] = process.argv.slice(2);

if (!ours || !theirs || more.length > 0) {
  console.error("Usage: node compare.mjs <our evidence folder> <their evidence folder>");
  process.exit(1);
}

const MAX_LISTED = 40;
/** Files this small, and words this short, match by chance. */
const MIN_FILE_BYTES = 200;
const MIN_WORDS = 7;

async function read(folder) {
  const { files, pages } = JSON.parse(await readFile(join(folder, "manifest.json"), "utf8"));
  const names = await readdir(folder, { recursive: true });
  const text = (pattern) => Promise.all(names.filter((name) => pattern.test(name)).map((name) => readFile(join(folder, name), "utf8")));
  const html = (await text(/(?:source|desktop-page-as-shown)\.html\.txt$/)).join("\n");
  return { files, pages, html, css: (await text(/\.css\.txt$/)).join("\n") };
}

const decode = (text) => text.replace(/&(?:#39|apos|rsquo);|[’‘]/g, "'").replace(/&(?:quot|ldquo|rdquo);|[“”]/g, '"').replace(/&amp;/g, "&").replace(/&nbsp;/g, " ");

function sentences(html) {
  const text = decode(html.replace(/<(script|style|template)\b[\s\S]*?<\/\1>/gi, " ").replace(/<!--[\s\S]*?-->/g, " ").replace(/<\/?(?:p|div|li|h\d|section|br|td|dt|dd|a|button|figcaption)\b[^>]*>/gi, "\n").replace(/<[^>]+>/g, ""));
  return new Set(text.split(/\n|(?<=[.!?])\s+/).map((line) => line.replace(/\s+/g, " ").trim()).filter((line) => line.split(" ").length >= MIN_WORDS));
}

const headings = (html) => new Set([...html.matchAll(/<h[1-6]\b[^>]*>([\s\S]*?)<\/h[1-6]>/gi)].map(([, inner]) => decode(inner.replace(/<[^>]+>/g, " ")).replace(/\s+/g, " ").trim()).filter((line) => line.split(" ").length >= 3));

/** First words of the common utility classes, which match on any two sites built with Tailwind or Bootstrap. */
const UTILITY = /^-?(?:absolute|align|animate|aspect|backdrop|bg|block|border|bottom|break|btn|col|container|content|cursor|d|decoration|divide|duration|ease|end|fill|flex|float|font|from|gap|grid|group|grow|h|hidden|hyphens|inline|inset|isolate|items|justify|leading|left|line|list|m[trblxy]?|max|min|mix|object|opacity|order|origin|outline|overflow|overscroll|p[trblxy]?|place|pointer|position|relative|right|ring|rotate|rounded|row|scale|scroll|select|self|shadow|shrink|size|skew|snap|space|start|static|sticky|stroke|table|text|to|top|touch|tracking|transform|transition|translate|truncate|underline|via|visible|w|whitespace|will|z)-/;

/** Names someone chose: with a separator, and not a utility class. */
function names({ html, css }) {
  const classes = [...html.matchAll(/\bclass=["']([^"']+)["']/g)].flatMap(([, list]) => list.split(/\s+/));
  const ids = [...html.matchAll(/\bid=["']([^"']+)["']/g)].map(([, id]) => `#${id}`);
  const data = [...html.matchAll(/\s(data-[a-z][\w-]{5,})(?==|\s|>)/g)].map(([, name]) => name);
  const variables = [...css.matchAll(/(--[a-zA-Z][\w-]{6,})\s*:/g)].map(([, name]) => name).filter((name) => !name.startsWith("--tw-"));
  return new Set([...classes, ...ids, ...data, ...variables].filter((name) => name.length >= 7 && /[-_]|[a-z][A-Z]/.test(name) && !UTILITY.test(name) && !/[:[\]/]|-\d+(?:\.\d+)?$/.test(name)));
}

const shared = (a, b) => [...a].filter((item) => b.has(item));
const list = (title, items, total) => {
  console.log(`\n## ${title}: ${items.length} shared${total === undefined ? "" : `, of ${total} on ours`}\n`);
  for (const item of items.slice(0, MAX_LISTED)) {
    console.log(`- ${item}`);
  }
  if (items.length > MAX_LISTED) {
    console.log(`- and ${items.length - MAX_LISTED} more`);
  }
};

const [us, them] = await Promise.all([read(ours), read(theirs)]);
const saved = ({ files }) => files.filter(({ url, bytes, page }) => url && !page && bytes >= MIN_FILE_BYTES);
const theirFiles = new Map(saved(them).map((file) => [file.sha256, file]));
const identical = saved(us).filter(({ sha256 }) => theirFiles.has(sha256));

console.log(`# What the two records share\n\n- **Ours:** ${us.pages[0].url}\n- **Theirs:** ${them.pages[0].url}`);
list("Identical files", identical.map((file) => (file.url === theirFiles.get(file.sha256).url ? `${file.url}, loaded by both from the same address` : `${file.url} is the same file as ${theirFiles.get(file.sha256).url}`)), saved(us).length);
const [ourLines, theirLines] = [sentences(us.html), sentences(them.html)];
list("Word-for-word lines", shared(ourLines, theirLines), ourLines.size);
const [ourHeadings, theirHeadings] = [headings(us.html), headings(them.html)];
list("Headings", shared(ourHeadings, theirHeadings), ourHeadings.size);
const [ourNames, theirNames] = [names(us), names(them)];
list("Names in the code", shared(ourNames, theirNames), ourNames.size);

/** What a copier usually changes or adds: whose name is on it, what it costs and where the money goes. */
function claims({ html, pages }) {
  const own = new URL(pages[0].finalUrl).hostname.replace(/^www\./, "");
  const tags = [...html.matchAll(/<meta\b[^>]*name=["']?(copyright|author|generator)["']?[^>]*content=["']([^"']+)["']/gi)].map(([, name, value]) => `${name.toLowerCase()} tag: ${decode(value)}`);
  const title = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1];
  const text = decode(html.replace(/<(script|style)\b[\s\S]*?<\/\1>/gi, " ").replace(/<[^>]+>/g, " "));
  const prices = [...text.matchAll(/(?:[$£€]\s?\d[\d,.]*\d|[$£€]\s?\d)/g)].map(([price]) => `price: ${price}`);
  const notices = [...text.matchAll(/(?:©|\(c\)|copyright)\s[^\n<]{3,80}/gi)].map(([line]) => `notice: ${line.replace(/\s+/g, " ").trim()}`);
  const links = [...html.matchAll(/<a\b[^>]*href=["'](https?:[^"']+)["']/gi)].filter(([, href]) => URL.canParse(href) && !new URL(href).hostname.endsWith(own)).map(([, href]) => `link to: ${href}`);
  return new Set([...(title ? [`title: ${decode(title).trim()}`] : []), ...tags, ...notices, ...prices, ...links]);
}
const ourClaims = claims(us);
const added = [...claims(them)].filter((item) => !ourClaims.has(item));
console.log(`\n## Only on theirs: names, prices and outside links\n\n${added.slice(0, MAX_LISTED).map((item) => `- ${item}`).join("\n") || "- none found"}`);

console.log("\nShared libraries, fonts and frameworks match on honest sites too, so strike those out. A rebuild by hand or with AI can share none of this and still be a copy: put the screenshots side by side and go through your list of design details.");
