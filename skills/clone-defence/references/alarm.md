# The copy alarm

Read this before the page for the site's stack.

## How it works

1. A short inline script sits in the `<head>` of every page. On your own domains it does nothing.
2. On any other domain it sends that page's address to an endpoint of yours.
3. The endpoint drops anything that isn't another public site, and emails you once for each copy, then monthly while it is up.

The script is inline because a copied page keeps its inline scripts while its bundles stop loading. The addresses are in base64 because copying tools rewrite the ones they can read.

## What it catches

| Copy | Caught |
| --- | --- |
| HTTrack, Wget, "Save page, complete", the page source pasted elsewhere | Yes |
| The same, with your name found and replaced | Yes |
| Single-file savers (SingleFile, Save Page WE), which strip scripts | No |
| A page rebuilt by hand or by an AI tool, or a screenshot | No |

Tell the user both halves. A quiet alarm doesn't mean nobody has copied the site.

## The parts to decide

**`siteUrl`** is the live address. Write it down as a constant or read it from the variable the site already uses for canonical links. Never take it from the request: a copy would then be told that it is the original.

**`otherDomains`** are the other domains that show the same site, such as `example.co.uk` or the host's own `example.vercel.app`. Subdomains already count as yours.

**Previews.** Leave the script out of preview builds instead of ignoring the whole host: thieves use Vercel and Netlify too. On Vercel, print it only when `process.env.VERCEL_ENV === "production"`; on Netlify, when `process.env.CONTEXT === "production"`.

**`notify`** should use whatever already sends the site's mail (look for the contact form). Otherwise any HTTP mail service or a chat webhook will do. Keep keys in environment variables.

**`store`** remembers who you've been told about. It needs `get(key)` and `set(key, value)` for strings:

| Where the site runs | Store |
| --- | --- |
| Cloudflare | A KV namespace: `{ get: (k) => env.COPIES.get(k), set: (k, v) => env.COPIES.put(k, v) }` |
| Vercel, Netlify | Upstash Redis or whatever database the site has: `{ get: (k) => redis.get(k), set: (k, v) => redis.set(k, v) }` |
| Its own server | The `fileStore` below |
| Nuxt | `useStorage`, shown in `vue-nuxt.md` |

`get` and `set` must throw when the store fails. One that quietly returns nothing would mean an email for every visit to the copy. If the site's own helper hides errors, wrap it.

With no store it uses memory, which a serverless host forgets, so the same copy can email you many times. Don't ship that.

```js
// file-store.mjs
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";

const fileFor = (folder, key) => join(folder, encodeURIComponent(key));

export const fileStore = (folder) => ({
  get: (key) => readFile(fileFor(folder, key), "utf8").catch(() => null),
  set: async (key, value) => {
    await mkdir(folder, { recursive: true });
    await writeFile(fileFor(folder, key), value);
  },
});
```

Keep that folder out of the public folder, and out of anything a deploy replaces.

## Things that stop it

- **A Content-Security-Policy.** `generate.mjs alarm` prints the hash to add to `script-src`, and the origin to add to `connect-src`: a copy that passes your headers on applies your policy to itself. If the policy uses nonces, give the script the page's nonce.
- **"Optimise my JavaScript" features** that delay or combine inline scripts. Exclude this one.
- **Middleware** in front of the endpoint: a redirect, a login, or a guard that refuses calls from other sites (look for `Sec-Fetch-Site`, `Origin` or CSRF checks). The alarm's call is cross-site by nature. Let this one path through and leave the guard on the rest.

## Privacy

It sends the copied page's address without its query, and nothing about the visitor. As with any request, the visitor's IP address reaches the server. Don't store it.

## Prove it

Before a deploy, use a local production build. Give the site and the copy different domains and open the copy in Chrome with `--host-resolver-rules="MAP *.example 127.0.0.1"`. Put the site on a `.localhost` name: Chrome leaves out the `Sec-Fetch` headers for plain `http` sites, so a cross-site guard would only bite once live.

After a deploy:

1. Run `scripts/check.mjs` on the live site.
2. Save the live page source, serve it from another hostname and open it in a browser. A name that points at your own machine, such as `copy.localtest.me`, works for the visit, and so does a spare domain. The endpoint ignores `localhost`, private addresses and `.test`, so those stay silent on purpose.
3. Wait for the email to arrive in a real inbox. A 204 from the endpoint isn't proof: it always answers 204.
