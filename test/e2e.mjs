// Builds a real app per stack from the code in the guides, copies it, serves the copies on another domain, opens them
// in Chrome and counts the emails. Needs the frameworks installed: APPS=<folder> node test/e2e.mjs next nuxt astro vue react wordpress

import { execFileSync, spawn } from "node:child_process";
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { dirname, extname, join } from "node:path";
import { fileURLToPath } from "node:url";

const SKILL = fileURLToPath(new URL("../skills/clone-defence/", import.meta.url));
const APPS = process.env.APPS;
const CHROME = process.env.CHROME_PATH ?? "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const sleep = (ms) => new Promise((done) => setTimeout(done, ms));
const mails = [];
const running = [];

const serve = (handler, port) => new Promise((done) => {
  const server = createServer(handler).listen(port, "127.0.0.1", () => done(server.address().port));
  running.push({ kill: () => { server.close(); server.closeAllConnections(); } });
});
const mailPort = await serve((request, response) => {
  let body = "";
  request.on("data", (chunk) => { body += chunk; }).on("end", () => { mails.push(JSON.parse(body)); response.end("{}"); });
}, 0);

/** Code blocks whose first line names a file, as the guide gives them. */
function guide(name, port) {
  const files = {};
  for (const page of ["alarm.md", name]) {
    for (const [, path, body] of readFileSync(join(SKILL, "references", page), "utf8").matchAll(/```\w+\n\/\/ (\S+\.\w+)\n([\s\S]*?)```/g)) {
      files[path] = body.replaceAll("https://example.com", `http://site.localtest.me:${port}`).replaceAll("https://api.resend.com/emails", `http://127.0.0.1:${mailPort}/emails`);
    }
  }
  return files;
}

function write(folder, files) {
  for (const [path, body] of Object.entries(files)) {
    mkdirSync(dirname(join(folder, path)), { recursive: true });
    writeFileSync(join(folder, path), body);
  }
}

function core(folder) {
  mkdirSync(folder, { recursive: true });
  for (const file of ["clone-defence.mjs", "clone-defence.d.mts"]) {
    cpSync(join(SKILL, "assets", file), join(folder, file));
  }
}

function start(folder, command, args, env = {}) {
  const child = spawn(command, args, { cwd: folder, env: { ...process.env, RESEND_API_KEY: "test", ...env }, detached: true, stdio: ["ignore", "pipe", "pipe"] });
  let log = "";
  child.stdout.on("data", (chunk) => { log += chunk; });
  child.stderr.on("data", (chunk) => { log += chunk; });
  running.push({ kill: () => { try { process.kill(-child.pid); } catch {} } });
  return () => log;
}

const bin = (folder, name) => join(folder, "node_modules/.bin", name);
const run = (folder, command, args, env = {}) => execFileSync(command, args, { cwd: folder, stdio: "pipe", env: { ...process.env, ...env } });

const stacks = {
  next(port) {
    const folder = join(APPS, "next");
    const { "file-store.mjs": store, ...files } = guide("nextjs.md", port);
    core(join(folder, "lib"));
    write(folder, { ...files, "lib/file-store.mjs": store, "app/page.tsx": `export default () => <h1>Site under test</h1>;`,
      "tsconfig.json": JSON.stringify({ compilerOptions: { jsx: "preserve", module: "esnext", moduleResolution: "bundler", target: "es2022", lib: ["dom", "esnext"], strict: true, noEmit: true, skipLibCheck: true, allowJs: true }, include: ["**/*.ts", "**/*.tsx"] }) });
    writeFileSync(join(folder, "next.config.mjs"), "export default { typescript: { ignoreBuildErrors: true } };");
    // Next stops one build in a while to advise an upgrade, and the next run goes through.
    try {
      run(folder, bin(folder, "next"), ["build"]);
    } catch {
      run(folder, bin(folder, "next"), ["build"]);
    }
    return start(folder, bin(folder, "next"), ["start", "-p", port, "-H", "127.0.0.1"]);
  },
  nuxt(port) {
    const folder = join(APPS, "nuxt");
    const { "file-store.mjs": _, ...files } = guide("vue-nuxt.md", port);
    core(join(folder, "shared"));
    write(folder, { ...files, "app/app.vue": "<template><h1>Site under test</h1></template>" });
    run(folder, bin(folder, "nuxt"), ["build"], { NUXT_TELEMETRY_DISABLED: "1" });
    return start(folder, process.execPath, [".output/server/index.mjs"], { PORT: port, HOST: "127.0.0.1" });
  },
  astro(port) {
    const folder = join(APPS, "astro");
    const { "file-store.mjs": store, ...files } = guide("astro.md", port);
    core(join(folder, "src/lib"));
    write(folder, { ...files, "src/lib/file-store.mjs": store,
      "src/pages/index.astro": `---\nimport Layout from "../layouts/Layout.astro";\n---\n<Layout><h1>Site under test</h1></Layout>`,
      "astro.config.mjs": `import node from "@astrojs/node";\nexport default { output: "server", adapter: node({ mode: "standalone" }) };` });
    run(folder, bin(folder, "astro"), ["build"], { ASTRO_TELEMETRY_DISABLED: "1" });
    return start(folder, process.execPath, ["dist/server/entry.mjs"], { PORT: port, HOST: "127.0.0.1" });
  },
  react: (port) => stacks.vue(port, "react", {
    "src/main.js": `import { createElement } from "react";\nimport { createRoot } from "react-dom/client";\ncreateRoot(document.querySelector("#app")).render(createElement("h1", null, "Site under test"));`,
    "vite.config.mjs": "export default { preview: { allowedHosts: true } };",
  }),
  async vue(port, name = "vue", files = {}) {
    const folder = join(APPS, name);
    const worker = join(APPS, "worker");
    const workerPort = port + 500;
    core(worker);
    write(worker, { "worker.mjs": readFileSync(join(SKILL, "assets/receivers/cloudflare-worker.mjs"), "utf8").replaceAll("https://example.com", `http://site.localtest.me:${port}`).replaceAll("https://api.resend.com/emails", `http://127.0.0.1:${mailPort}/emails`),
      "wrangler.json": JSON.stringify({ name: "alarm", main: "worker.mjs", compatibility_date: "2026-11-01", kv_namespaces: [{ binding: "COPIES", id: "local" }], vars: { RESEND_API_KEY: "test" } }) });
    const tag = run(folder, process.execPath, [join(SKILL, "scripts/generate.mjs"), "alarm", "--site", `http://site.localtest.me:${port}`, "--endpoint", `http://alarm.localtest.me:${workerPort}/seen`]).toString().split("\n")[0];
    write(folder, { "index.html": `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Test</title>${tag}</head><body><div id="app"></div><script type="module" src="/src/main.js"></script></body></html>`,
      "src/main.js": `import { createApp } from "vue";\nimport App from "./App.vue";\ncreateApp(App).mount("#app");`, "src/App.vue": "<template><h1>Site under test</h1></template>",
      "vite.config.mjs": `import vue from "@vitejs/plugin-vue";\nexport default { plugins: [vue()], preview: { allowedHosts: true } };`, ...files });
    run(folder, bin(folder, "vite"), ["build"]);
    const log = start(worker, process.env.WRANGLER, ["dev", "--local", "--ip", "127.0.0.1", "--port", String(workerPort)], { WRANGLER_SEND_METRICS: "false", CI: "1" });
    await until(`http://127.0.0.1:${workerPort}/seen`, log);
    return start(folder, bin(folder, "vite"), ["preview", "--port", port, "--host", "127.0.0.1"]);
  },
  wordpress(port) {
    const folder = join(APPS, "wordpress");
    rmSync(folder, { recursive: true, force: true });
    mkdirSync(join(folder, "mail"), { recursive: true });
    write(folder, { "mu/catch-mail.php": `<?php add_filter("pre_wp_mail", function ($_, $mail) { file_put_contents("/mail/" . uniqid() . ".json", wp_json_encode($mail)); return true; }, 10, 2);` });
    setInterval(() => { for (const file of readdirSync(join(folder, "mail"))) { mails.push(JSON.parse(readFileSync(join(folder, "mail", file), "utf8"))); rmSync(join(folder, "mail", file)); } }, 200).unref();
    write(folder, { "blueprint.json": JSON.stringify({ steps: [{ step: "activatePlugin", pluginPath: "clone-defence/clone-defence.php" }] }) });
    return start(folder, "npx", ["-y", "--prefer-offline", "@wp-playground/cli@3.1.65", "server", "--wp=7.2", `--port=${port}`, `--site-url=http://site.localtest.me:${port}`, "--blueprint=blueprint.json",
      `--mount=${join(SKILL, "assets/wordpress/clone-defence")}:/wordpress/wp-content/plugins/clone-defence`, `--mount=${join(folder, "mu")}:/wordpress/wp-content/mu-plugins`, `--mount-before-install=${join(folder, "mail")}:/mail`]);
  },
};

async function until(url, log) {
  for (let i = 0; i < 180; i++) {
    const response = await fetch(url).catch(() => null);
    if (response && response.status < 500) return;
    await sleep(500);
  }
  throw new Error(`${url} never answered.\n${log().slice(-1500)}`);
}

async function visit(url) {
  const profile = mkdtempSync(join(tmpdir(), "e2e-"));
  const child = spawn(CHROME, ["--headless=new", `--user-data-dir=${profile}`, "--no-first-run", "--remote-debugging-port=0", url], { stdio: "ignore" });
  await sleep(5000);
  const gone = new Promise((done) => child.once("exit", done));
  child.kill();
  await gone;
  rmSync(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
}

const TYPES = { ".html": "text/html", ".js": "text/javascript", ".mjs": "text/javascript", ".css": "text/css" };
const host = (folder, port) => serve((request, response) => {
  const path = join(folder, decodeURIComponent(new URL(request.url, "http://x").pathname));
  const file = existsSync(path) && !path.endsWith("/") ? path : join(path, "index.html");
  try { const body = readFileSync(file); response.setHeader("content-type", TYPES[extname(file)] ?? "application/octet-stream"); response.end(body); } catch { response.statusCode = 404; response.end(); }
}, port);

const findIndex = (folder) => readdirSync(folder, { recursive: true }).filter((file) => file.endsWith("index.html") && readFileSync(join(folder, file), "utf8").includes("atob(")).sort((a, b) => b.length - a.length)[0];

const copiers = {
  source: async (site, folder) => writeFileSync(join(folder, "index.html"), await (await fetch(site)).text()),
  renamed: async (site, folder) => writeFileSync(join(folder, "index.html"), (await (await fetch(site)).text()).replaceAll("site.localtest.me", "mine.localtest.me").replaceAll("Example", "Mine")),
  wget: (site, folder) => { try { run(folder, "wget", ["-q", "-e", "robots=off", "-p", "-k", "-E", "-nH", site]); } catch {} },
  httrack: (site, folder) => { try { run(folder, "httrack", [site, "-O", folder, "-r2", "-s0", "-q", "-I0"]); } catch {} },
};

let port = 4710;
let failed = false;
const check = (ok, text) => { failed ||= !ok; console.log(`  ${ok ? "pass" : "FAIL"}  ${text}`); };

try {
  for (const name of process.argv.slice(2)) {
    port += 10;
    console.log(name);
    for (const state of [".data", ".wrangler"]) rmSync(join(APPS, name === "vue" ? "worker" : name, state), { recursive: true, force: true });
    const log = await stacks[name](port);
    const site = `http://site.localtest.me:${port}/`;
    await until(site, log);
    mails.length = 0;

    await visit(site);
    await visit(`http://127.0.0.1:${port}/`);
    check(mails.length === 0, `quiet on the site itself and on a private address (${mails.length} emails)`);

    for (const [copier, copy] of Object.entries(copiers)) {
      const folder = mkdtempSync(join(tmpdir(), `copy-${copier}-`));
      await copy(site, folder);
      const index = findIndex(folder);
      const copyPort = await host(folder, 0);
      const page = `http://${name}-${copier}.localtest.me:${copyPort}/${index ?? ""}`;
      mails.length = 0;
      await visit(page);
      check(Boolean(index) && mails.length === 1 && mails[0].subject === `Possible copy of site.localtest.me: ${name}-${copier}.localtest.me`, `${copier}: ${mails[0]?.subject ?? (index ? "no email" : "no copy made")}`);
      if (copier === "source") {
        await visit(page);
        check(mails.length === 1, "a second visit to the same copy sends nothing more");
      }
      rmSync(folder, { recursive: true, force: true });
    }

    if (mails.length === 0) console.log(log().slice(-1500));
  }
} catch (error) {
  failed = true;
  console.error(error.stdout?.toString().slice(-3000) ?? "", error.stderr?.toString().slice(-3000) ?? "", error.message);
} finally {
  for (const { kill } of running) kill();
}

process.exit(failed ? 1 : 0);
