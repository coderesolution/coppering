# Coppering

An agent skill that helps protect a website you own from being copied, and helps you act when it has been.

You can't stop a public website being copied. You can notice quickly, prove it, and get it taken down.

- **Copy alarm:** emails you when your site's code runs on someone else's domain.
- **Bot rules:** turns away AI training crawlers and copying tools, and keeps search and link previews.
- **Notices:** says in the code who owns the site.
- **Check:** shows what a live site has and lacks.
- **Evidence:** a dated, fingerprinted record of your site, or of a suspected copy.
- **Compare:** what two records have in common.
- **When you've been copied:** what to do, in order.

## Install

Copy `skills/coppering` into your agent's skills folder. For Claude Code that is `~/.claude/skills/`:

```bash
git clone https://github.com/coderesolution/coppering.git
mkdir -p ~/.claude/skills
cp -R coppering/skills/coppering ~/.claude/skills/
```

It was called Clone defence until 29 December 2026. If you have that version, delete `~/.claude/skills/clone-defence` once you've copied this one. On WordPress, note your settings, then swap the old plugin for this one and enter them again: its settings and alarm address have new names.

Then ask for what you want: "protect this site from being copied", or "someone is selling my site as a template, help".

The scripts also run on their own, with Node 22 and no dependencies:

```bash
node skills/coppering/scripts/check.mjs https://example.com
```

## Where it works

| Stack | Tested |
| --- | --- |
| Next.js 16, Nuxt 4, Astro 7, WordPress 7.2, and Vue 3 or React with Vite 8 and the Cloudflare Worker | 28 December 2026: a real app, copied four ways, one email for each copy |
| SvelteKit, React Router, Express, Webflow, Framer, Squarespace, Shopify | Written, not run |

## What it won't catch

A copy saved as a single file, a page rebuilt by hand or by an AI tool, or a screenshot. The alarm needs your code to be on the copy. For the rest you have the evidence.

## Tests

`npm test` runs the unit tests. `test/e2e.mjs` builds an app per stack from the code in the guides and copies it with real tools.

This is practical help, not legal advice.
