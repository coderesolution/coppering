#!/usr/bin/env node
// Prints the pieces to paste in. Changes nothing.
//   node generate.mjs alarm      --site https://example.com --endpoint /api/seen [--also example.co.uk]
//   node generate.mjs notice     --site https://example.com --owner "Example Ltd" [--terms /terms] [--registered "UK 6000001"]
//   node generate.mjs robots     --owner "Example Ltd" --site https://example.com [--terms /terms]
//   node generate.mjs cloudflare --site https://example.com
//   node generate.mjs nginx

import { createHash } from "node:crypto";
import { parseArgs } from "node:util";
import { alarmScript, ownHosts } from "../assets/clone-defence.mjs";
import { BLOCKED_VISITORS, ROBOTS_ONLY, SITE_COPIERS, TRAINING_BOTS } from "./bots.mjs";

const { positionals, values } = parseArgs({
  allowPositionals: true,
  options: {
    site: { type: "string" }, endpoint: { type: "string" }, also: { type: "string", multiple: true, default: [] },
    owner: { type: "string" }, terms: { type: "string" }, registered: { type: "string" },
  },
});

function need(...names) {
  const missing = names.filter((name) => !values[name]);

  if (missing.length > 0) {
    console.error(`Missing ${missing.map((name) => `--${name}`).join(", ")}`);
    process.exit(1);
  }
}

function noticeLines({ owner, terms, site, registered }) {
  return [
    `Copyright ${owner}. All rights reserved.`,
    "The design, code and images of this site are not licensed for copying, scraping, rebuilding, resale or use as a template, by hand or with an AI tool.",
    ...(registered ? [`Registered designs: ${registered}.`] : []),
    ...(terms ? [`Terms: ${new URL(terms, site).href}`] : []),
  ];
}

const escapeHtml = (text) => text.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;");

const commands = {
  alarm() {
    need("site", "endpoint");
    const script = alarmScript({ siteUrl: values.site, endpointUrl: values.endpoint, otherDomains: values.also });
    const hash = createHash("sha256").update(script).digest("base64");
    return `<script>${script}</script>\n\nIf the site sends a Content-Security-Policy, add to script-src:\n'sha256-${hash}'\n\nand to connect-src:\n${new URL(values.endpoint, values.site).origin}`;
  },
  notice() {
    need("site", "owner");
    const lines = noticeLines(values);
    return [
      `<!--\n${lines.map((line) => `  ${line.replace(/--/g, "- -")}`).join("\n")}\n-->`,
      `<meta name="copyright" content="${escapeHtml(lines[0])}">`,
      ...(values.terms ? [`<link rel="license" href="${escapeHtml(new URL(values.terms, values.site).href)}">`] : []),
    ].join("\n");
  },
  robots() {
    need("site", "owner");
    return [
      ...noticeLines(values).map((line) => `# ${line}`),
      "",
      "# AI training is not welcome. Search and AI answers that link back are.",
      ...[...TRAINING_BOTS, ...ROBOTS_ONLY].map((bot) => `User-agent: ${bot}`),
      "Disallow: /",
      "",
      "# The shared opt-out for AI training (IETF draft, October 2026).",
      "User-agent: __usage_ai-training",
      "Disallow: /",
      "",
      "# Programs that save a whole site.",
      ...SITE_COPIERS.map((bot) => `User-agent: ${bot}`),
      "Disallow: /",
    ].join("\n");
  },
  cloudflare() {
    need("site");
    const [host] = ownHosts(values.site);
    const names = BLOCKED_VISITORS.map((bot) => `lower(http.user_agent) contains "${bot.toLowerCase()}"`).join(" or ");
    return `(http.host in {"${host}" "www.${host}"} and http.request.uri.path ne "/robots.txt" and (${names}))`;
  },
  nginx() {
    return [
      "# In http {}",
      "map $http_user_agent $unwanted_bot {\n  default 0;",
      `  "~*(${BLOCKED_VISITORS.join("|")})" 1;\n}`,
      "\n# In server {}",
      "if ($unwanted_bot) { set $refuse 1; }",
      'if ($uri = "/robots.txt") { set $refuse 0; }',
      "if ($refuse) { return 403; }",
    ].join("\n");
  },
};

const command = commands[positionals[0]];

if (!command) {
  console.error(`Say what to print: ${Object.keys(commands).join(", ")}`);
  process.exit(1);
}

console.log(command());
