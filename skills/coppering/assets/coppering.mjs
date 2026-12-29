// Copy alarm: tells you when a page of your site runs on someone else's domain.
// Plain JavaScript on the web-standard Request and Response, so any framework can use it.

const MAX_PAGE_LENGTH = 2048;
const REMIND_AFTER_DAYS = 30;

/** Honest mirrors of a page, which a reader opened or an archive keeps. */
const MIRRORS = ["translate.goog", "web.archive.org", "archive.ph", "archive.today", "archive.is", "cc.bingj.com"];

const LOCAL_NAME = /(?:^|\.)(?:localhost|local|test|internal)$/;
const PRIVATE_IPV4 = /^(?:0|10|127|169\.254|192\.168|172\.(?:1[6-9]|2\d|3[01]))\./;

const ANSWER = { status: 204, headers: { "access-control-allow-origin": "*", "cache-control": "no-store" } };

const bareHost = (hostname) => hostname.toLowerCase().replace(/^www\./, "").replace(/\.$/, "");
const isWithin = (host, parent) => host === parent || host.endsWith(`.${parent}`);

/** `siteUrl` first, then any other domain the same site answers on. Subdomains count as yours. */
export function ownHosts(siteUrl, otherDomains = []) {
  return [new URL(siteUrl).hostname, ...otherDomains].map(bareHost);
}

/**
 * The script for the <head> of every page, without its <script> tag.
 * Inline, because a copied page keeps its inline scripts while its bundles stop loading. Base64, because copying tools,
 * and anyone who finds and replaces your name, rewrite any address they can read.
 */
export function alarmScript({ siteUrl, endpointUrl, otherDomains = [] }) {
  const mark = btoa(`${ownHosts(siteUrl, otherDomains).join(",")} ${new URL(endpointUrl, siteUrl).href}`);

  return `(()=>{const[o,u]=atob("${mark}").split(" "),l=location,h=l.hostname.replace(/^www\\./,"");if(h&&!o.split(",").some(d=>h===d||h.endsWith("."+d)))fetch(u+"?of="+o.split(",")[0]+"&from="+encodeURIComponent(l.origin+l.pathname)).catch(()=>{})})()`;
}

function isPublicHost(host) {
  return host.includes(".") && !host.startsWith("[") && !LOCAL_NAME.test(host) && !PRIVATE_IPV4.test(host);
}

/** Null for anything but another public site's own page. A browser sets `Origin` itself; a script can still forge it. */
export function readReport(request, { siteUrl, otherDomains = [], ignoreHosts = [] }) {
  const params = new URL(request.url).searchParams;
  const from = params.get("from") ?? "";
  const own = ownHosts(siteUrl, otherDomains);

  if (from.length > MAX_PAGE_LENGTH || !URL.canParse(from) || (params.get("of") ?? own[0]) !== own[0]) {
    return null;
  }

  const page = new URL(from);
  const host = bareHost(page.hostname);

  if (!/^https?:$/.test(page.protocol) || page.origin !== request.headers.get("origin") || !isPublicHost(host)) {
    return null;
  }

  if ([...own, ...MIRRORS, ...ignoreHosts].some((known) => isWithin(host, known))) {
    return null;
  }

  return { host, page: `${page.origin}${page.pathname}`, site: own[0] };
}

export function alarmMessage({ host, page, site }) {
  return {
    subject: `Possible copy of ${site}: ${host}`,
    text: [
      `Page: ${page}`,
      "",
      `Code from ${site} ran in a browser on this address, which isn't one of yours.`,
      "",
      "Check first: reports can be faked, so look at the page with care before you act on it.",
      "If it's real: save dated screenshots and the page source before you contact anyone.",
    ].join("\n"),
  };
}

/** For trying it out. A server that restarts or runs in several places forgets, and tells you again. */
export function memoryStore() {
  const values = new Map();
  return { get: async (key) => values.get(key) ?? null, set: async (key, value) => void values.set(key, value) };
}

const copyKey = ({ site, host }) => `copy:${site}:${host}`;

/** True once for a new copy, then once a month while it is still up. Stops at `dailyLimit` new addresses a day. */
export async function shouldNotify(store, report, { dailyLimit = 10, now = new Date() } = {}) {
  const key = copyKey(report);
  const dayKey = `copies:${report.site}:${now.toISOString().slice(0, 10)}`;
  const last = await store.get(key);

  if (last && now.getTime() - Date.parse(last) < REMIND_AFTER_DAYS * 86_400_000) {
    return false;
  }

  const today = Number((await store.get(dayKey)) ?? 0);

  if (today >= dailyLimit) {
    return false;
  }

  await store.set(dayKey, String(today + 1));
  await store.set(key, now.toISOString());
  return true;
}

/**
 * The endpoint the script calls: `(request, waitUntil?) => Promise<Response>`.
 *
 * - `store`: anything with async `get(key)` and `set(key, value)` for strings.
 * - `notify`: sends `{ subject, text }` to you, by whatever the site already sends mail with.
 * - `waitUntil`: hand over your platform's, so the work finishes after the answer has gone.
 */
export function createReceiver({ siteUrl, otherDomains, ignoreHosts, store = memoryStore(), notify, dailyLimit }) {
  async function raise(report) {
    if (await shouldNotify(store, report, { dailyLimit })) {
      console.warn(`Possible copy of ${report.site}: ${report.page}`);

      try {
        await notify(alarmMessage(report), report);
      } catch (error) {
        // Forgotten again, so the next visit to the copy has another go at telling you.
        await store.set(copyKey(report), "");
        throw error;
      }
    }
  }

  return async function receive(request, waitUntil) {
    const report = readReport(request, { siteUrl, otherDomains, ignoreHosts });

    if (report) {
      const work = raise(report).catch((error) => console.error("Copy alarm failed:", error));

      if (waitUntil) {
        waitUntil(work);
      } else {
        await work;
      }
    }

    // The same answer either way, open to any origin, so the copy's console shows nothing.
    return new Response(null, ANSWER);
  };
}
