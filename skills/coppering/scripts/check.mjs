#!/usr/bin/env node
// Looks at a live site you own and says what protection it has. Reads pages only; sends no copy report.
//   node check.mjs https://example.com [--json]

import { createHash } from "node:crypto";
import http from "node:http";
import https from "node:https";
import { parseArgs } from "node:util";
import { BLOCKED_VISITORS, ROBOTS_ONLY, SITE_COPIERS, TRAINING_BOTS, WELCOME_BOTS } from "./bots.mjs";

const BROWSER = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Safari/537.36";
const { positionals, values } = parseArgs({ allowPositionals: true, options: { json: { type: "boolean", default: false } } });

if (!positionals[0] || !URL.canParse(positionals[0])) {
  console.error("Usage: node check.mjs https://example.com [--json]");
  process.exit(1);
}

const get = (url, headers = {}) =>
  fetch(url, { headers: { "user-agent": BROWSER, ...headers }, signal: AbortSignal.timeout(20_000) });

const home = await get(positionals[0]);
const site = new URL(home.url);
const html = await home.text();

if (!home.ok) {
  console.error(`${home.url} answered ${home.status} to a normal browser, so there is nothing to check.`);
  process.exit(1);
}

const results = [];
const add = (state, name, detail) => results.push({ state, name, detail });

const inlineScripts = (page) =>
  [...page.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)].filter(([, attributes]) => !/\bsrc\s*=/i.test(attributes));

/** The alarm hides "<hosts> <endpoint>" in base64, so look for that shape in any inline script. */
function findAlarm(page) {
  for (const [, attributes, body] of inlineScripts(page)) {
    for (const [, mark] of body.matchAll(/atob\(\s*["'`]([A-Za-z0-9+/=]+)["'`]\s*\)/g)) {
      const [hosts, endpoint, ...rest] = Buffer.from(mark, "base64").toString("utf8").split(" ");

      if (rest.length === 0 && endpoint && URL.canParse(endpoint)) {
        return { attributes, body, hosts: hosts.split(","), endpoint };
      }
    }
  }

  return null;
}

/** Node's fetch won't send Sec-Fetch headers of our choosing, so this one goes out by hand. */
function callAsCopy(url, headers) {
  return new Promise((done, fail) => {
    const { get: send } = url.startsWith("https:") ? https : http;
    send(url, { headers: { "user-agent": BROWSER, ...headers }, timeout: 20_000 }, (response) => {
      response.resume();
      done({ status: response.statusCode, headers: response.headers });
    }).on("timeout", function () { this.destroy(new Error("no answer in 20 seconds")); }).on("error", fail);
  });
}

const bare = (host) => host.replace(/^www\./, "");

async function checkAlarm() {
  const alarm = findAlarm(html);

  if (!alarm) {
    return add("missing", "Copy alarm", "No alarm script found in the home page.");
  }

  if (!alarm.hosts.includes(bare(site.hostname))) {
    return add("problem", "Copy alarm", `The script was made for ${alarm.hosts.join(", ")}, so it reports your own site as a copy.`);
  }

  const enforced = home.headers.get("content-security-policy");
  const policy = enforced ?? home.headers.get("content-security-policy-report-only") ?? "";
  const scriptPolicy = policy.split(";").map((part) => part.trim()).find((part) => /^script-src(-elem)?\s/.test(part))
    ?? policy.split(";").map((part) => part.trim()).find((part) => part.startsWith("default-src ")) ?? "";
  const hash = createHash("sha256").update(alarm.body).digest("base64");
  const nonce = alarm.attributes.match(/\bnonce=["']?([^"'\s>]+)/)?.[1];
  const hashed = scriptPolicy.includes(`'sha256-${hash}'`) || (nonce && scriptPolicy.includes(`'nonce-${nonce}'`));
  const inlineAllowed = scriptPolicy.includes("'unsafe-inline'") && !/'(?:nonce|sha\d+)-/.test(scriptPolicy);

  if (scriptPolicy && !hashed && !inlineAllowed) {
    add(enforced ? "problem" : "missing", "Alarm and security policy", `The Content-Security-Policy ${enforced ? "blocks" : "is report-only, and would block"} the script. Add 'sha256-${hash}' to script-src, and ${new URL(alarm.endpoint).origin} to connect-src.`);
  }

  // What a browser on a copy sends. Some sites refuse calls from other domains, which would silence the alarm.
  const fromCopy = { origin: "https://check.invalid", "sec-fetch-site": "cross-site", "sec-fetch-mode": "cors", "sec-fetch-dest": "empty" };
  const answer = await callAsCopy(alarm.endpoint, fromCopy).catch((error) => ({ status: error.message }));

  if (!(answer.status >= 200 && answer.status < 300)) {
    return add("problem", "Copy alarm", `The script is in place, but its endpoint ${alarm.endpoint} answered ${answer.status} to a page on another domain. Look for a login, a redirect or a cross-site guard in front of it.`);
  }

  if (!["*", "https://check.invalid"].includes(answer.headers["access-control-allow-origin"])) {
    add("problem", "Alarm endpoint", "It answers, but doesn't allow other origins, so a copy's browser console shows an error.");
  }

  add("ok", "Copy alarm", `In place, reporting to ${alarm.endpoint}.`);

  const links = [...html.matchAll(/<a\b[^>]*\bhref=["']([^"'#]+)["']/gi)]
    .filter(([, href]) => URL.canParse(href, site)).map(([, href]) => new URL(href, site))
    .filter((url) => url.origin === site.origin && url.pathname !== site.pathname && !/\.\w{2,5}$/.test(url.pathname))
    .map((url) => url.origin + url.pathname);
  const pages = [...new Set(links)].slice(0, 5);
  const without = [];

  for (const page of pages) {
    const response = await get(page);

    if (response.ok && !findAlarm(await response.text())) {
      without.push(new URL(page).pathname);
    }
  }

  if (without.length > 0) {
    add("problem", "Alarm on other pages", `Missing from ${without.join(", ")}.`);
  } else if (pages.length > 0) {
    add("ok", "Alarm on other pages", `Found on ${pages.length} more ${pages.length === 1 ? "page" : "pages"}.`);
  }
}

/** Which names a robots.txt turns away from the whole site. */
function turnedAway(robots) {
  const away = new Set();
  let agents = [];
  let inRules = false;

  for (const line of robots.split(/\r?\n/)) {
    const [, field, value] = line.replace(/#.*/, "").match(/^\s*([\w-]+)\s*:\s*(.*?)\s*$/) ?? [];

    if (!field) {
      continue;
    }

    if (field.toLowerCase() === "user-agent") {
      agents = inRules ? [value.toLowerCase()] : [...agents, value.toLowerCase()];
      inRules = false;
    } else {
      inRules = true;

      if (field.toLowerCase() === "disallow" && value === "/") {
        for (const agent of agents) {
          away.add(agent);
        }
      }
    }
  }

  return away;
}

async function checkRobots() {
  const response = await get(new URL("/robots.txt", site));
  const away = response.ok ? turnedAway(await response.text()) : new Set();
  const named = (bots) => bots.filter((bot) => !away.has(bot.toLowerCase()));

  for (const [name, bots] of [["AI training in robots.txt", [...TRAINING_BOTS, ...ROBOTS_ONLY]], ["Copying tools in robots.txt", SITE_COPIERS]]) {
    const missing = named(bots);
    add(missing.length > 0 ? "missing" : "ok", name, missing.length > 0 ? `Not turned away: ${missing.join(", ")}.` : `Turns away ${bots.join(", ")}.`);
  }

  const shutOut = WELCOME_BOTS.filter((bot) => away.has(bot.toLowerCase()));

  if (away.has("*") || shutOut.length > 0) {
    add("problem", "Search in robots.txt", away.has("*") ? "Turns every crawler away, search included." : `Turns away ${shutOut.join(", ")}.`);
  }
}

async function checkBlocking() {
  const answers = async (bots) => {
    const list = [];
    for (const bot of bots) {
      list.push([bot, (await get(site, { "user-agent": `Mozilla/5.0 (compatible; ${bot}/1.0)` })).status]);
    }
    return list;
  };
  // A server error or a missing page turns nobody away on purpose.
  const isRefusal = (status) => [401, 403, 406, 429, 451].includes(status);
  const letIn = (await answers(BLOCKED_VISITORS)).filter(([, status]) => !isRefusal(status)).map(([bot]) => bot);
  const refused = (await answers(WELCOME_BOTS)).filter(([, status]) => status >= 400).map(([bot, status]) => `${bot} (${status})`);

  add(letIn.length > 0 ? "missing" : "ok", "Unwanted bots refused", letIn.length > 0 ? `Still get in: ${letIn.join(", ")}.` : `Refuses ${BLOCKED_VISITORS.join(", ")}.`);
  add(refused.length > 0 ? "problem" : "ok", "Search and previews let in", refused.length > 0
    ? `Refused: ${refused.join(", ")}. Some hosts refuse a faked Googlebot on purpose, so check in Search Console.`
    : `${WELCOME_BOTS.length} checked by name.`);
}

function checkNotice() {
  const found = [
    [/<meta\b[^>]*name=["']?copyright/i, "copyright tag"],
    [/<link\b[^>]*rel=["']?license/i, "licence link"],
    [/"copyrightHolder"/, "copyright holder in structured data"],
    [/<!--[^>]*(?:copyright|©|all rights reserved)/i, "comment in the page source"],
  ].filter(([pattern]) => pattern.test(html)).map(([, name]) => name);
  add(found.length > 0 ? "ok" : "missing", "Notice in the code", found.length > 0 ? `Has a ${found.join(", a ")}.` : "Nothing in the code says who owns this.");

  const text = html.replace(/<(script|style)\b[\s\S]*?<\/\1>/gi, " ").replace(/<!--[\s\S]*?-->/g, " ").replace(/<[^>]+>/g, " ");
  add(/©|&copy;|&#169;|copyright/i.test(text) ? "ok" : "missing", "Notice people can see", /©|&copy;|&#169;|copyright/i.test(text) ? "The page has a visible copyright line." : "No visible copyright line. Optional, and a design choice.");
}

async function checkSourceMaps() {
  const scripts = [...html.matchAll(/<script\b[^>]*\bsrc=["']([^"']+)["']/gi), ...html.matchAll(/<link\b[^>]*rel=["']modulepreload["'][^>]*href=["']([^"']+)["']/gi)]
    .filter(([, src]) => URL.canParse(src, site)).map(([, src]) => new URL(src, site)).filter((url) => url.origin === site.origin).slice(0, 8);
  const open = [];

  for (const script of scripts) {
    const map = new URL(script);
    map.pathname += ".map";
    const response = await get(map);

    if (response.ok && (await response.text()).trimStart().startsWith("{")) {
      open.push(map.pathname);
    }
  }

  add(open.length > 0 ? "problem" : "ok", "Source maps", open.length > 0
    ? `Anyone can read your original source: ${open.join(", ")}.`
    : `None public on ${scripts.length} scripts checked.`);
}

await checkAlarm();
await checkRobots();
await checkBlocking();
checkNotice();
await checkSourceMaps();

if (values.json) {
  console.log(JSON.stringify({ site: site.href, checkedAt: new Date().toISOString(), results }, null, 2));
} else {
  console.log(`${site.href}, ${new Date().toISOString()}\n`);
  for (const { state, name, detail } of results) {
    console.log(`${state.padEnd(8)} ${name}\n         ${detail}`);
  }
  console.log("\nBots were checked by the name they give, not with the real crawlers.");
}

process.exitCode = results.some(({ state }) => state === "problem") ? 1 : 0;
