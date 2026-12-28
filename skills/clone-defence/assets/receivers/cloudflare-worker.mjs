// A copy alarm of its own, for a site with no server: Vue or React built to static files, Webflow, Framer, Shopify.
// One Worker can watch several sites. Bind a KV namespace as COPIES, and set RESEND_API_KEY as a secret.

import { createReceiver } from "./clone-defence.mjs";

const SITES = [{ siteUrl: "https://example.com", to: "you@example.com" }];
const FROM = "Copy alarm <alarm@example.com>";

export default {
  async fetch(request, env, ctx) {
    const of = new URL(request.url).searchParams.get("of");
    const site = SITES.find(({ siteUrl }) => new URL(siteUrl).hostname.replace(/^www\./, "") === of);

    if (!site) {
      return new Response(null, { status: 204, headers: { "access-control-allow-origin": "*" } });
    }

    const receive = createReceiver({
      ...site,
      store: { get: (key) => env.COPIES.get(key), set: (key, value) => env.COPIES.put(key, value) },
      notify: async ({ subject, text }) => {
        const response = await fetch("https://api.resend.com/emails", {
          method: "POST",
          headers: { authorization: `Bearer ${env.RESEND_API_KEY}`, "content-type": "application/json" },
          body: JSON.stringify({ from: FROM, to: site.to, subject, text }),
        });

        if (!response.ok) {
          throw new Error(`Resend answered ${response.status}`);
        }
      },
    });

    return receive(request, (work) => ctx.waitUntil(work));
  },
};
