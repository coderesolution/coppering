# Any other stack

The site needs two things: the script in the `<head>` of every page, and something that answers its call.

## React built with Vite, and other static sites

The same as "Vue built with Vite" in `vue-nuxt.md`: the tag goes in `index.html`, and the Worker receives.

## Webflow, Framer, Squarespace, Shopify

There is no server to add a route to, so deploy `assets/receivers/cloudflare-worker.mjs` once and point the tag at it. One Worker can serve every site you look after.

Paste the tag where the platform takes custom head code: Webflow in Site settings, Framer in its site settings, Squarespace in Code injection, Shopify in `theme.liquid`. On some plans this costs extra. Add the platform's own address for the site, such as `example.webflow.io`, with `--also`.

## The Worker

1. Copy `cloudflare-worker.mjs` and `clone-defence.mjs` into a folder and fill in `SITES` and `FROM`.
2. Create a KV namespace and bind it as `COPIES`.
3. Set `RESEND_API_KEY` as a secret, or change `notify` to the mail service the user has.
4. Deploy it, then print the tag with its address.

Creating it touches the user's Cloudflare account, so agree on that first.

## A framework with web-standard requests

SvelteKit, React Router, Remix, Hono, Bun and Deno all hand you a `Request`:

```js
// SvelteKit: src/routes/api/seen/+server.js
export const GET = ({ request }) => receive(request);
```

## Express, Fastify and plain Node

```js
app.get("/api/seen", async (req, res) => {
  const request = new Request(new URL(req.originalUrl, "https://example.com"), {
    headers: req.headers.origin ? { origin: req.headers.origin } : {},
  });
  const answer = await receive(request);
  res.status(answer.status).set(Object.fromEntries(answer.headers)).end();
});
```

## Laravel, Rails, Django, Drupal

Use the Worker, or port `readReport` and `shouldNotify` from `clone-defence.mjs`. The WordPress plugin is the same logic in PHP. Keep every check in `readReport`: they are what stops strangers filling your inbox.
