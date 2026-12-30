# Coppering

An agent skill that helps protect a website you own from being copied, and helps you act when it has been.

You can't make a public website impossible to copy. Anything a browser shows can be saved, or rebuilt from a
screenshot. What you can do is turn away the tools that say who they are, hear about a copy, prove it, and get it
taken down.

## In plain terms

- It says who owns the site, in the code.
- It turns away the crawlers and copying tools that give their names.
- It emails you when your site's code turns up on someone else's domain.
- It keeps a dated record you can put in front of a host, a marketplace or a solicitor.
- It walks you through what to do when you've been copied.

It does not stop a person, or a tool driving a real browser, from saving what that browser shows. Nothing does.

## The layers

| Layer | What it does | What it's for |
| --- | --- | --- |
| Notices | Puts the owner and the rights in the code, and offers a visible line | Nobody can say they didn't know |
| Bot rules | Asks in robots.txt, then refuses at the edge | Removes the tools that announce themselves, and keeps search and link previews |
| Copy alarm | A copy of your pages reports itself by email | You hear about a copy when someone first opens it |
| Check | Reads a live site and lists what it has and lacks | Knowing where you stand |
| Evidence and compare | A dated, fingerprinted record of a site, and a list of what two records share | Proof you can hand over |
| When you've been copied | The steps in order, with the message drafted for you to send | Getting it taken down |

## What each kind of copier meets

| Copied with | What happens |
| --- | --- |
| A ripping tool such as HTTrack or Wget | Turned away if it gives its name. If it still gets a copy and that copy goes online, the copy reports itself |
| An AI training crawler | Turned away if it gives its name |
| "Save page, complete", or the page source pasted elsewhere | The copy reports itself once it's online |
| A single-file save | Nothing. It drops the script the alarm needs. You have the evidence |
| An AI agent fetching files itself, with no browser | It gets the files. If it puts them online as they are, the copy reports itself |
| An AI agent or service driving a real browser | It gets what a visitor gets |
| A rebuild by hand, or by AI from a screenshot | Nothing of yours is on the copy for the alarm to find. You have the evidence |
| Search engines and link previews | Let in |

## How it works

### Copy alarm

1. A short inline script sits in the `<head>` of every page. On your own domains it does nothing.
2. On any other domain it sends that page's address to a small endpoint on your site, without its query and with
   nothing about the visitor.
3. The endpoint drops anything that isn't another public site, and emails you once for each copy, then monthly
   while it is up.

The script is inline because a copied page keeps its inline scripts while its bundles stop loading. The addresses
are in base64 because copying tools rewrite the ones they can read. Anyone can send the endpoint a made-up report,
so a report is a lead to check, not proof.

### Bot rules

Two steps: ask in `robots.txt`, then refuse at the edge by user agent.

- **Turned away:** AI training crawlers (GPTBot, ClaudeBot, CCBot, Bytespider, Amazonbot, meta-externalagent) and
  copying tools (HTTrack, Wget).
- **Let in:** search, AI search that links back, and link previews (Googlebot, bingbot, OAI-SearchBot,
  ChatGPT-User, Claude-SearchBot, PerplexityBot, LinkedInBot and the like).

A tool that lies about its name passes both steps.

### Notices

A notice in the page's code that names the owner and the rights, and a visible line if you want one.

### Evidence and compare

`evidence.mjs` saves a dated folder for one address: screenshots at desktop and phone width, the page source and
the page as the browser built it, its scripts, styles, pictures and fonts, the headers and every request, the
time, the server's addresses, and a SHA-256 fingerprint of every file. It needs Chrome.

`compare.mjs` takes two such folders and lists identical files, word-for-word lines, headings and shared names in
the code, then the names, prices and outside links that only the second one has. It finds leads for a person to
judge. It doesn't say who copied whom.

## Limits

- **A browser gets everything.** A person saving the page, a headless browser, and an agent or service that drives
  one are all served what a visitor is served.
- **The alarm needs your code on the copy.** It stays silent for a single-file save, a rebuild by hand or by AI,
  and a screenshot.
- **Bot rules only work on honest names.**
- **A report to the alarm can be faked.** Check it before you act on it.

## Install

Copy `skills/coppering` into your agent's skills folder. For Claude Code that is `~/.claude/skills/`:

```bash
git clone https://github.com/coderesolution/coppering.git
mkdir -p ~/.claude/skills
cp -R coppering/skills/coppering ~/.claude/skills/
```

It was called Clone defence until 29 December 2026. If you have that version, delete
`~/.claude/skills/clone-defence` once you've copied this one. On WordPress, note your settings, then swap the old
plugin for this one and enter them again: its settings and alarm address have new names.

Then ask for what you want: "protect this site from being copied", or "someone is selling my site as a template,
help".

The scripts also run on their own, with Node 22 and no dependencies:

```bash
node skills/coppering/scripts/check.mjs https://example.com
```

## Where it works

| Stack | Tested |
| --- | --- |
| Next.js 16, Nuxt 4, Astro 7, WordPress 7.2, and Vue 3 or React with Vite 8 and the Cloudflare Worker | 28 December 2026: a real app, copied four ways, one email for each copy |
| SvelteKit, React Router, Express, Webflow, Framer, Squarespace, Shopify | Written, not run |

## Tests

`npm test` runs the unit tests. `test/e2e.mjs` builds an app per stack from the code in the guides and copies it
with real tools.

This is practical help, not legal advice.
