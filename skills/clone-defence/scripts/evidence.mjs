#!/usr/bin/env node
// Saves a dated record of web pages: screenshots, source, files, headers and fingerprints. Never overwrites one.
//   node evidence.mjs https://example.com https://example.com/work --out ./evidence [--label "Our site"] [--wait 5]
// Use it on your own site after a launch, and on a suspected copy before you contact anyone. Needs Node 22 and Chrome.

import { spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { resolve4, resolve6, resolveNs } from "node:dns/promises";
import { existsSync } from "node:fs";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { isIP } from "node:net";
import { tmpdir } from "node:os";
import { basename, extname, join, resolve } from "node:path";
import { parseArgs } from "node:util";

const MAX_FILES = 250;
const MAX_FILE_BYTES = 25 * 1024 * 1024;
const MAX_PAGE_HEIGHT = 40_000;
/** Chrome repeats the page past 16,384 pixels, and can hang on a tall picture of a page with 3D graphics, so it is saved in parts. */
const PART_PIXELS = 5000;
const MAX_SCREENS = 25;
const MAX_WAIT_MS = 30_000;
const SIZES = [["desktop", 1440, 900, false], ["phone", 390, 844, true]];

const { positionals, values } = parseArgs({
  allowPositionals: true,
  options: { out: { type: "string", default: "evidence" }, label: { type: "string" }, wait: { type: "string", default: "4" } },
});

if (positionals.length === 0 || positionals.some((url) => !/^https?:\/\//.test(url) || !URL.canParse(url))) {
  console.error('Usage: node evidence.mjs https://example.com [more pages] --out ./evidence [--label "Our site"] [--wait 5]');
  process.exit(1);
}

const CHROME = [
  process.env.CHROME_PATH,
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  "/Applications/Chromium.app/Contents/MacOS/Chromium",
  "/usr/bin/google-chrome", "/usr/bin/google-chrome-stable", "/usr/bin/chromium", "/usr/bin/chromium-browser",
  "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
  "C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe",
].find((path) => path && existsSync(path));

if (!CHROME) {
  console.error("Chrome wasn't found. Set CHROME_PATH to it.");
  process.exit(1);
}

const sleep = (ms) => new Promise((done) => setTimeout(done, ms));
const sha256 = (data) => createHash("sha256").update(data).digest("hex");
const slug = (text) => text.toLowerCase().replace(/[^a-z0-9.]+/g, "-").replace(/^[-.]+|[-.]+$/g, "").slice(0, 80) || "home";

/** A page under study is a stranger's: it must not make this machine ask for something on your own network. */
const isPublic = (url) => /^https?:$/.test(url.protocol) && !isIP(url.hostname.replace(/^\[|\]$/g, ""))
  && url.hostname.includes(".") && !/(?:^|\.)(?:localhost|local|internal|test)$/.test(url.hostname);

const startedAt = new Date();
const stamp = startedAt.toISOString().slice(0, 16).replace("T", "-").replace(":", "");
const folder = resolve(values.out, `${stamp}-${slug(new URL(positionals[0]).hostname)}`);

if (existsSync(folder)) {
  console.error(`${folder} already exists. Evidence is never overwritten.`);
  process.exit(1);
}

await mkdir(folder, { recursive: true });

const manifest = [];
const skipped = [];

async function save(path, data, details = {}) {
  await mkdir(join(folder, path, ".."), { recursive: true });
  await writeFile(join(folder, path), data, { flag: "wx" });
  manifest.push({ file: path, sha256: sha256(data), bytes: Buffer.byteLength(data), savedAt: new Date().toISOString(), ...details });
}

async function openChrome() {
  const profile = await mkdtemp(join(tmpdir(), "clone-defence-"));
  const extra = process.env.CLONE_DEFENCE_CHROME_ARGS?.split(" ").filter(Boolean) ?? [];
  const child = spawn(CHROME, ["--headless=new", "--remote-debugging-port=0", `--user-data-dir=${profile}`, "--no-first-run", "--hide-scrollbars", "--mute-audio", "--disable-background-networking", "--disable-component-update", "--disable-sync", ...extra, "about:blank"], { stdio: ["ignore", "ignore", "pipe"] });
  const address = await new Promise((done, fail) => {
    let log = "";
    child.stderr.on("data", (chunk) => {
      log += chunk;
      const found = log.match(/ws:\/\/\S+/)?.[0];
      if (found) {
        done(found);
      }
    });
    child.on("exit", () => fail(new Error("Chrome closed before it was ready.")));
    setTimeout(() => fail(new Error("Chrome took too long to start.")), 30_000).unref();
  });
  const socket = new WebSocket(address);
  await new Promise((done, fail) => { socket.onopen = done; socket.onerror = fail; });

  let id = 0;
  const waiting = new Map();
  const listeners = new Set();
  socket.onmessage = ({ data }) => {
    const message = JSON.parse(data);
    const call = waiting.get(message.id);

    if (call) {
      waiting.delete(message.id);
      message.error ? call.fail(new Error(message.error.message)) : call.done(message.result);
    } else {
      for (const listener of listeners) {
        listener(message);
      }
    }
  };

  const send = (method, params = {}, sessionId) => new Promise((done, fail) => {
    const call = ++id;
    const late = setTimeout(() => {
      waiting.delete(call);
      fail(new Error(`Chrome gave no answer to ${method}`));
    }, MAX_WAIT_MS);
    waiting.set(call, {
      done: (result) => { clearTimeout(late); done(result); },
      fail: (error) => { clearTimeout(late); fail(error); },
    });
    socket.send(JSON.stringify({ id: call, method, params, sessionId }));
  });

  return {
    send, listeners,
    async close() {
      const closed = new Promise((done) => child.once("exit", done));
      socket.close();
      child.kill();
      await Promise.race([closed, sleep(5000)]);
      await rm(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }).catch(() => {});
    },
  };
}

/** Screenshots, the page as the browser built it, and every file it asked for. */
async function look(chrome, url, name, [device, width, height, mobile], shots) {
  const { targetId } = await chrome.send("Target.createTarget", { url: "about:blank" });
  const { sessionId } = await chrome.send("Target.attachToTarget", { targetId, flatten: true });
  const send = (method, params) => chrome.send(method, params, sessionId);
  const seen = new Map();
  let loaded = false;
  const listener = (message) => {
    if (message.sessionId !== sessionId) {
      return;
    }
    if (message.method === "Page.loadEventFired") {
      loaded = true;
    }
    if (message.method === "Network.responseReceived") {
      const { response, type } = message.params;
      seen.set(response.url, { url: response.url, type, status: response.status, mime: response.mimeType, address: response.remoteIPAddress });
    }
  };
  chrome.listeners.add(listener);

  await send("Page.enable");
  await send("Network.enable");
  await send("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: mobile ? 2 : 1, mobile });
  const { errorText } = await send("Page.navigate", { url });

  if (errorText) {
    throw new Error(`${url} didn't open: ${errorText}`);
  }

  for (let i = 0; i < 60 && !loaded; i++) {
    await sleep(500);
  }

  await sleep(Number(values.wait) * 1000);
  const shoot = async (file, clip) => {
    const { data } = await send("Page.captureScreenshot", { format: "png", captureBeyondViewport: Boolean(clip), ...(clip && { clip }) });
    shots.push([`${name}/${file}`, Buffer.from(data, "base64"), { page: url, takenAt: new Date().toISOString() }]);
  };
  await shoot(`${device}-first-screen.png`);

  // Scrolls as a visitor would, so late pictures load and effects tied to scrolling are caught in place.
  const scrollTo = async (top) => {
    await send("Runtime.evaluate", { expression: `scrollTo({top:${top},behavior:"instant"})` });
    await sleep(700);
  };
  const contentSize = async () => (await send("Page.getLayoutMetrics")).cssContentSize;
  const measure = async () => Math.ceil((await contentSize()).height);
  for (let screen = 1; screen <= MAX_SCREENS && screen * height < (await measure()); screen++) {
    await scrollTo(screen * height);
    await shoot(`${device}-screens/${String(screen + 1).padStart(2, "0")}.png`);
  }
  await scrollTo(0);

  const { result } = await send("Runtime.evaluate", { expression: "document.documentElement.outerHTML", returnByValue: true });
  shots.push([`${name}/${device}-page-as-shown.html.txt`, result.value ?? "", { page: url }]);

  const pageHeight = await measure();
  // A page with no viewport tag is laid out wider than the phone, and would lose its right-hand side.
  const pageWidth = Math.min(Math.max(width, Math.ceil((await contentSize()).width)), 4000);
  const partHeight = Math.floor(PART_PIXELS / (mobile ? 2 : 1));
  for (let top = 0, part = 1; top < Math.min(pageHeight, MAX_PAGE_HEIGHT); top += partHeight, part++) {
    await shoot(`${device}-whole-page-${part}.png`, { x: 0, y: top, width: pageWidth, height: Math.min(partHeight, pageHeight - top), scale: 1 });
  }

  chrome.listeners.delete(listener);
  await chrome.send("Target.closeTarget", { targetId });

  return { requests: [...seen.values()], pageHeight };
}

/** A heavy page can hang Chrome, so each go gets a new one. What was caught before a hang is still saved. */
async function lookTwice(url, name, size) {
  let shots = [];
  let seen = { requests: [], pageHeight: null };

  for (let go = 1; go <= 2; go++) {
    const taken = [];
    const chrome = await openChrome();

    try {
      seen = await look(chrome, url, name, size, taken);
      shots = taken;
      break;
    } catch (error) {
      shots = taken.length > shots.length ? taken : shots;

      if (go === 2) {
        skipped.push(`${url} at ${size[0]} size, after ${shots.length} files: ${error.message}`);
      }
    } finally {
      await chrome.close();
    }
  }

  for (const shot of shots) {
    await save(...shot);
  }

  return seen;
}

async function savePage(url, index) {
  const name = `${String(index + 1).padStart(2, "0")}-${slug(new URL(url).pathname)}`;
  const response = await fetch(url, { signal: AbortSignal.timeout(30_000) });
  await save(`${name}/source.html.txt`, Buffer.from(await response.arrayBuffer()), { page: url, url: response.url, status: response.status });
  await save(`${name}/headers.json`, JSON.stringify(Object.fromEntries(response.headers), null, 2), { page: url });

  const requests = new Map();
  const heights = {};

  for (const size of SIZES) {
    const seen = await lookTwice(url, name, size);
    heights[size[0]] = seen.pageHeight;
    for (const request of seen.requests) {
      requests.set(request.url, request);
    }
  }

  await save(`${name}/requests.json`, JSON.stringify([...requests.values()], null, 2), { page: url });
  return { url, finalUrl: response.url, status: response.status, server: response.headers.get("server"), heights, requests: [...requests.values()] };
}

/** Saved as .txt where a file could run, so opening the folder never runs a stranger's code. */
async function saveFiles(pages) {
  const wanted = new Map(pages.flatMap(({ requests }) => requests).filter(({ type, status }) => status < 400 && ["Script", "Stylesheet", "Image", "Font"].includes(type)).map((request) => [request.url, request]));

  for (const [address, { type }] of [...wanted].slice(0, MAX_FILES)) {
    if (!address.startsWith("http")) {
      continue;
    }

    if (!URL.canParse(address) || !isPublic(new URL(address))) {
      skipped.push(`${address}: not a public address`);
      continue;
    }

    try {
      const response = await fetch(address, { headers: { referer: pages[0].finalUrl }, signal: AbortSignal.timeout(30_000) });

      if (!response.ok || Number(response.headers.get("content-length")) > MAX_FILE_BYTES) {
        throw new Error(response.ok ? "too large" : `answered ${response.status}`);
      }

      const data = Buffer.from(await response.arrayBuffer());
      const { pathname } = new URL(address);
      const extension = extname(pathname).replace(/[^.\w]/g, "").slice(0, 8);
      const inert = ["Script", "Stylesheet"].includes(type) || extension === ".svg" ? ".txt" : "";
      await save(`files/${sha256(address).slice(0, 10)}-${slug(basename(pathname, extension))}${extension}${inert}`, data, { url: address });
    } catch (error) {
      skipped.push(`${address}: ${error.message}`);
    }
  }

  if (wanted.size > MAX_FILES) {
    skipped.push(`${wanted.size - MAX_FILES} more files, past the limit of ${MAX_FILES}`);
  }
}

const pages = [];

for (const [index, url] of positionals.entries()) {
  console.log(`Saving ${url}`);
  pages.push(await savePage(url, index));
}

await saveFiles(pages);
const { hostname } = new URL(pages[0].finalUrl);
const lookup = async (find) => find(hostname).catch(() => []);
const parent = hostname.split(".").slice(-2).join(".");
const addresses = [...(await lookup(resolve4)), ...(await lookup(resolve6))];
const nameservers = await resolveNs(hostname).catch(() => resolveNs(parent)).catch(() => []);

const fingerprints = `${manifest.map(({ sha256: hash, file }) => `${hash}  ${file}`).join("\n")}\n`;
await writeFile(join(folder, "SHA256SUMS"), fingerprints, { flag: "wx" });
await writeFile(join(folder, "manifest.json"), JSON.stringify({ startedAt, finishedAt: new Date(), label: values.label, addresses, nameservers, pages: pages.map(({ requests, ...page }) => page), files: manifest, skipped }, null, 2), { flag: "wx" });
await writeFile(join(folder, "RECORD.md"), `# ${values.label ?? hostname}

Saved ${startedAt.toISOString()} (UTC), by clone-defence.

| Page | Answer | Height at 1440px | Height at 390px |
| --- | --- | --- | --- |
${pages.map(({ url, finalUrl, status, heights }) => `| ${finalUrl === url ? url : `${url}, which went to ${finalUrl}`} | ${status} | ${heights.desktop ?? "?"}px | ${heights.phone ?? "?"}px |`).join("\n")}

- **Addresses:** ${addresses.join(", ") || "not found"}
- **Name servers:** ${nameservers.join(", ") || "not found"}
- **Server says:** ${pages[0].server ?? "nothing"}
- **Files saved:** ${manifest.length}, listed in manifest.json with their addresses and times
- **Fingerprint of the whole record:** \`${sha256(fingerprints)}\` (the SHA-256 of SHA256SUMS)
- **Not saved:** ${skipped.length === 0 ? "nothing was left out" : `${skipped.length}, listed in manifest.json`}

To check nothing has changed since, run \`shasum -a 256 -c SHA256SUMS\` in this folder.
Email the fingerprint to yourself or your solicitor today: it ties this record to the date. Keep the folder as it is, and put notes beside it, not in it.
`, { flag: "wx" });

console.log(`\nSaved ${manifest.length} files to ${folder}`);
console.log(`Fingerprint: ${sha256(fingerprints)}`);
if (skipped.length > 0) {
  console.log(`Left out ${skipped.length}:\n${skipped.slice(0, 10).map((item) => `- ${item}`).join("\n")}\nThe full list is in manifest.json. If a page is missing its pictures, run it again.`);
}
