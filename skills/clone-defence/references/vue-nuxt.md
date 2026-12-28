# Vue and Nuxt

## Nuxt

Copy `assets/clone-defence.mjs` and `assets/clone-defence.d.mts` into `shared/`.

```ts
// nuxt.config.ts
import { alarmScript } from "./shared/clone-defence.mjs";

const siteUrl = "https://example.com";

export default defineNuxtConfig({
  app: {
    head: {
      meta: [{ name: "copyright", content: "Copyright Example Ltd. All rights reserved." }],
      script: [{ innerHTML: alarmScript({ siteUrl, endpointUrl: "/api/seen" }), tagPosition: "head" }],
    },
  },
  nitro: { storage: { copies: { driver: "fs", base: "./.data/copies" } } },
});
```

```ts
// server/api/seen.get.ts
import { createReceiver } from "../../shared/clone-defence.mjs";

const receive = createReceiver({
  siteUrl: "https://example.com",
  store: {
    get: (key) => useStorage("copies").getItem<string>(key),
    set: (key, value) => useStorage("copies").setItem(key, value),
  },
  notify: async ({ subject, text }) => {
    await $fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { authorization: `Bearer ${process.env.RESEND_API_KEY}` },
      body: { from: "Copy alarm <alarm@example.com>", to: "you@example.com", subject, text },
    });
  },
});

export default defineEventHandler((event) => receive(toWebRequest(event), (work) => event.waitUntil(work)));
```

- **The storage driver has to suit the host.** `fs` is for a server of your own. On Vercel, Netlify or Cloudflare use one of Nitro's drivers for a store they offer.
- **robots.txt:** `public/robots.txt`, or the config of the robots module if the site has one. Merge, don't replace.
- **`nuxt generate`** has no server: use the Worker, as below.

## Vue built with Vite

A Vite app is static files, so it needs somewhere to report to. Use the Worker in `assets/receivers/cloudflare-worker.mjs`, or a route on the API the app already talks to (`other-stacks.md`). Then print the tag with the endpoint's full address:

```bash
node scripts/generate.mjs alarm --site https://example.com --endpoint https://alarm.example.com/seen
```

Paste it into the `<head>` of `index.html`, not into a component: a component is in the bundle. Vite leaves inline scripts as they are. The notice goes beside it, and robots.txt in `public/`.
