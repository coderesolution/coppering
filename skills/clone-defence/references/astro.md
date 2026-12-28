# Astro

Copy `assets/clone-defence.mjs` and `assets/clone-defence.d.mts` into `src/lib/`. The endpoint needs an adapter. A fully static site uses the Worker in `assets/receivers/` instead.

```ts
// src/lib/copy-alarm.ts
import { alarmScript, createReceiver } from "./clone-defence.mjs";
import { fileStore } from "./file-store.mjs";

const siteUrl = "https://example.com";

export const copyAlarm = alarmScript({ siteUrl, endpointUrl: "/api/seen" });

export const receiveCopyReport = createReceiver({
  siteUrl,
  store: fileStore(".data/copies"),
  notify: async ({ subject, text }) => {
    const response = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { authorization: `Bearer ${process.env.RESEND_API_KEY}`, "content-type": "application/json" },
      body: JSON.stringify({ from: "Copy alarm <alarm@example.com>", to: "you@example.com", subject, text }),
    });

    if (!response.ok) {
      throw new Error(`The mail service answered ${response.status}`);
    }
  },
});
```

```ts
// src/pages/api/seen.ts
import type { APIRoute } from "astro";
import { receiveCopyReport } from "../../lib/copy-alarm";

export const prerender = false;

export const GET: APIRoute = ({ request }) => receiveCopyReport(request);
```

```astro
// src/layouts/Layout.astro
---
import { copyAlarm } from "../lib/copy-alarm";
---
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <title>Example</title>
    <meta name="copyright" content="Copyright Example Ltd. All rights reserved." />
    <script is:inline set:html={copyAlarm} />
  </head>
  <body><slot /></body>
</html>
```

- **Previews:** print the script only on the live build. `alarm.md` says how to tell.
- **`is:inline` matters.** Without it Astro bundles the script, and a copy may never load it.
- **On Cloudflare,** use a KV store, and pass the platform's `waitUntil` as the second argument of `receiveCopyReport`.
- **robots.txt:** `public/robots.txt`, or the site's own `robots.txt.ts`.
