# Next.js (App Router)

Copy `assets/clone-defence.mjs` and `assets/clone-defence.d.mts` into `lib/`. This example is for a site on its own server, with `file-store.mjs` from `alarm.md`. On Vercel or Netlify, swap in a hosted store. Use the site's own mailer if it has one.

```ts
// lib/copy-alarm.ts
import { alarmScript, createReceiver } from "./clone-defence.mjs";
import { fileStore } from "./file-store.mjs";

const siteUrl = "https://example.com";

// Not on previews: they run on other domains, and would report themselves.
const isLive = process.env.VERCEL_ENV ? process.env.VERCEL_ENV === "production" : process.env.NODE_ENV === "production";

export const copyAlarm = isLive ? alarmScript({ siteUrl, endpointUrl: "/api/seen" }) : null;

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
// app/api/seen/route.ts
import { after } from "next/server";
import { receiveCopyReport } from "../../../lib/copy-alarm";

export const GET = (request: Request) => receiveCopyReport(request, (work) => after(work));
```

```tsx
// app/layout.tsx
import type { ReactNode } from "react";
import { copyAlarm } from "../lib/copy-alarm";

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <head>
        <meta name="copyright" content="Copyright Example Ltd. All rights reserved." />
        {copyAlarm && <script dangerouslySetInnerHTML={{ __html: copyAlarm }} />}
      </head>
      <body>{children}</body>
    </html>
  );
}
```

- **Use a plain `<script>`,** not `next/script`: that one is added by the bundle, which a copy may not load.
- **The notice:** JSX can't print an HTML comment, so put the "not licensed" sentence in the `copyright` tag too. Add `<link rel="license">` if there is a terms page.
- **The live address on Vercel:** the project's own `*.vercel.app` production address shows the site too. Add it to `otherDomains`.
- **robots.txt:** if the site has `app/robots.ts`, keep it and add the bots there. It can't write comments, which is a small loss. If it has none, use `public/robots.txt`.
- **Refusing bots in the app:** `proxy.ts` (`middleware.ts` before Next 16) runs before cached pages, so it works here when there is no firewall to use:

  ```ts
  const UNWANTED = /gptbot|claudebot|ccbot|bytespider|amazonbot|meta-externalagent|httrack|wget/i;

  if (request.nextUrl.pathname !== "/robots.txt" && UNWANTED.test(request.headers.get("user-agent") ?? "")) {
    return new NextResponse(null, { status: 403 });
  }
  ```
- **Source maps:** keep `productionBrowserSourceMaps` off.
- **`output: "export"`** has no server: use the Worker in `assets/receivers/`, and give `alarmScript` its full address.
- **Pages Router:** put the script in `pages/_document.tsx`. An API route gets Node's request, so build a web one, as in the Express example in `other-stacks.md`.
