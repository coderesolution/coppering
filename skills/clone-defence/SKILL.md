---
name: clone-defence
description: Protect a website you own from being copied, scraped, ripped or resold as a template, and deal with it when it happens. Adds a copy alarm that emails you when your site's code runs on another domain, turns away AI training bots and copying tools without hurting search, puts ownership notices in the code, checks what a live site has, saves dated evidence, compares a suspected copy with the original, and prepares a takedown. Works with Next.js, React, Vue, Nuxt, Astro, WordPress, and hosted builders such as Webflow and Framer through a small Worker. Use it whenever someone says their site was stolen, ripped, cloned or sold as a template, asks how to stop scrapers or AI copying their site, wants to block GPTBot or HTTrack, wants proof of what their site looked like on a date, or asks what to send a copier, even if they don't name this skill. Not for scraping or copying other people's sites, or for general bot, spam or DDoS problems.
---

# Clone defence

Nobody can make a public website impossible to copy: anything a browser shows can be saved, or rebuilt from a screenshot. What works is making a copy quick to notice, easy to prove and fast to take down. Say so early, because people arrive hoping for a wall.

## Choose the job

| The user wants | Do |
| --- | --- |
| To protect a site | "Protect a site" below |
| To know how a site stands | Run `check.mjs`, then explain what is missing and what it's worth |
| Help with a site that has been copied | `references/copied.md`, starting with evidence |
| A record of their site today | `references/evidence.md` |

Only work on a site the user owns or looks after. If that isn't clear, ask.

The scripts are in `scripts/`, need Node 22 and have no dependencies. `evidence.mjs` also needs Chrome.

## Protect a site

1. **Look first.** Find the stack, where the site is hosted, how it sends mail, who writes robots.txt, whether it sends a Content-Security-Policy, and how previews are built. Run `node scripts/check.mjs <live address>` for the starting point.
2. **Agree the plan** in a few lines: what you'll add, where alarms will go, and the legal name for the notice. Ask only for what the code and the site don't tell you.
3. **Add the copy alarm.** Read `references/alarm.md`, then the page for the stack:
   - Next.js: `references/nextjs.md`
   - Vue, Nuxt: `references/vue-nuxt.md`
   - Astro: `references/astro.md`
   - WordPress: `references/wordpress.md`, one plugin that also covers steps 4 and 5
   - React on its own, Webflow, Framer, Shopify, SvelteKit, Express, anything else: `references/other-stacks.md`
4. **Add the notice** to the code, and offer a visible line: `references/notices.md`.
5. **Turn away unwanted bots,** in robots.txt first and then at the edge: `references/bots.md`.
6. **Save the evidence folder** of the live site: `references/evidence.md`. It's the piece people skip and the one a claim rests on.
7. **Prove it.** After the deploy, run `check.mjs` again and do the copy test at the end of `references/alarm.md`. Until an email has reached a real inbox, say the alarm is installed, not that it works.

Fit the site's own habits: its folders, its env handling, its mailer, its lint rules. The files in `assets/` are there to be copied in and adapted, with the checks in `readReport` left whole.

## Ask before

- changing anything in a hosting, DNS or Cloudflare account, or creating a Worker;
- deploying, or activating a plugin on a live site;
- sending anything to a copier, a host or a marketplace. Prepare it; the user sends it;
- submitting a page to a public archive, because that publishes it.

## Leave out

These come up often. Each costs visitors more than copiers:

- **Blocking right-click, selection or DevTools.** It breaks accessibility and stops no tool.
- **Hidden instructions to AI in the page.** Agents treat them as an attack, and search engines count hidden text as spam.
- **A challenge page for every visitor, tarpits, or poisoned pages.** They risk real visitors and search.
- **Scrambling all the code.** It slows the site and a screenshot walks past it.
- **Changing what a copy shows: breaking it, redirecting it, or putting up a warning, however polite.** It lands on the copy's visitors, can hit an honest mirror or your own staging site, and muddies your position. Report it and have it taken down.

## Finish with

What was added and where, what the check and the copy test showed, what this won't catch, and what is left for the user, such as an account change or the visible line. This is practical help, not legal advice: say so whenever it gets to letters, registration or damages.
