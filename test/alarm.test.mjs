import assert from "node:assert/strict";
import { test } from "node:test";
import vm from "node:vm";
import { alarmScript, createReceiver, memoryStore, readReport, shouldNotify } from "../skills/clone-defence/assets/clone-defence.mjs";

const site = { siteUrl: "https://www.studio.example", otherDomains: ["studio.co.example"] };
const endpointUrl = "/api/seen";

function calls(address, options = {}) {
  const sent = [];
  const { origin, hostname, pathname } = new URL(address);
  vm.runInNewContext(alarmScript({ ...site, endpointUrl, ...options }), {
    atob, encodeURIComponent, location: { origin: hostname ? origin : "null", hostname, pathname },
    fetch: async (url) => void sent.push(url),
  });
  return sent;
}

const report = (page, { origin = new URL(page).origin, of = "studio.example" } = {}) =>
  new Request(`https://www.studio.example/api/seen?of=${of}&from=${encodeURIComponent(page)}`, { headers: { origin } });

test("silent on every address of our own, and on a saved file", () => {
  for (const own of ["https://studio.example/", "https://www.studio.example/a", "https://staging.studio.example/", "https://studio.co.example/", "file:///Users/me/page.html"]) {
    assert.deepEqual(calls(own), [], own);
  }
});

test("a copy reports its page, without the query", () => {
  assert.deepEqual(calls("https://notstudio.example/work?utm=1#x"), [
    "https://www.studio.example/api/seen?of=studio.example&from=https%3A%2F%2Fnotstudio.example%2Fwork",
  ]);
});

test("neither the hostname nor the endpoint can be read in the script", () => {
  assert.doesNotMatch(alarmScript({ ...site, endpointUrl }), /studio|api\/seen|https/);
});

test("the receiver takes a public copy and nothing else", () => {
  assert.deepEqual(readReport(report("https://www.thief.example/work"), site), { host: "thief.example", page: "https://www.thief.example/work", site: "studio.example" });
  const refused = [
    report("https://thief.example/", { origin: "https://other.example" }), report("https://staging.studio.example/"), report("https://studio.co.example/"),
    report("http://localhost:3000/"), report("http://192.168.1.4/"), report("http://studio.test/"), report("https://studio-example.translate.goog/"),
    report("https://thief.example/", { of: "someone.example" }), report(`https://thief.example/${"a".repeat(3000)}`),
    new Request("https://www.studio.example/api/seen"), new Request("https://www.studio.example/api/seen?from=javascript:alert(1)"),
  ];
  for (const request of refused) assert.equal(readReport(request, site), null, request.url.slice(0, 120));
  assert.equal(readReport(report("https://site-git-main.vercel.app/"), { ...site, ignoreHosts: ["vercel.app"] }), null);
});

test("one message a copy, again after a month, and ten new ones a day at most", async () => {
  const store = memoryStore();
  const at = (host, day) => shouldNotify(store, { host, site: "s" }, { now: new Date(day) });
  assert.deepEqual([await at("a", "2027-01-01"), await at("a", "2027-01-20"), await at("a", "2027-02-02")], [true, false, true]);
  const day = [];
  for (let i = 0; i < 12; i++) day.push(await at(`h${i}`, "2027-03-01"));
  assert.equal(day.filter(Boolean).length, 10);
});

test("a message that failed to send is tried again on the next visit", async () => {
  const { error, warn } = console; console.error = console.warn = () => {};
  let tries = 0;
  const receive = createReceiver({ ...site, notify: async () => { if (++tries === 1) throw new Error("no mail"); } });
  for (let i = 0; i < 3; i++) await receive(report("https://thief.example/"));
  Object.assign(console, { error, warn });
  assert.equal(tries, 2);
});

test("answers the same whatever happens, and a failing mailer never shows", async () => {
  const messages = [];
  const error = console.error; const warn = console.warn; console.error = console.warn = () => {};
  const good = createReceiver({ ...site, notify: async (message) => void messages.push(message) });
  const bad = createReceiver({ ...site, notify: async () => { throw new Error("no mail"); } });
  const answers = [await good(report("https://thief.example/")), await good(report("http://localhost/")), await bad(report("https://thief.example/"))];
  console.error = error; console.warn = warn;
  for (const answer of answers) { assert.equal(answer.status, 204); assert.equal(answer.headers.get("access-control-allow-origin"), "*"); }
  assert.equal(messages.length, 1);
  assert.equal(messages[0].subject, "Possible copy of studio.example: thief.example");
});
