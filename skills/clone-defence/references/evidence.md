# Evidence

A claim rests on showing what the site looked like, when, and that the copy has the same choices in it. That's easy to save today and hard to rebuild next year.

## Save a record

The record proves today, not last year. For who came first, see "Older proof" below.

```bash
node scripts/evidence.mjs https://example.com https://example.com/work --out ./evidence --label "Example, launch"
```

Give it the home page, then the pages with the most design in them. Each run makes one new dated folder with:

- screenshots at desktop and phone width: the first screen, the whole page, and each screen as a visitor scrolls;
- the page source, the page as the browser built it, the headers and every request;
- the scripts, styles, pictures and fonts;
- the time, the server's addresses, and a SHA-256 fingerprint of every file.

Look at the screenshots before you call it done. If a preloader is in the way, raise `--wait`. If a cookie banner covers the page, say so.

Then the user should email the fingerprint to themselves or a solicitor, which ties the folder to the date, and keep the folder somewhere backed up. Outside a public repository: it holds the whole site. Make a new one after each redesign, and never edit an old one.

## List the odd details

Write a short file beside the folder, not in it, listing 10 to 20 choices nobody would make by accident: an off-grid gap, an odd angle, a rounded corner on one side only, an unusual easing, the order of a strange section, a joke in the copy. Note where each one is.

These matter most against an AI rebuild. In our test an agent rewrote every word and dropped every hidden mark, and still carried over all the layout's quirks. Don't add errors or anything that harms accessibility just to have them.

Older proof helps too: dated commits, design file history, invoices, award pages, and any copies in the Wayback Machine.

## When it's someone else's page

The same command saves a suspected copy, with `--label "Suspected copy"`. Visiting shows the server your IP address, as any visit does, and looks up the domain's address and name servers. That isn't contact, but it isn't invisible. It opens the page in a clean browser profile, never downloads from private addresses, and saves scripts as text so nothing runs later. Saving their page as evidence doesn't make it yours to publish.

## Compare

```bash
node scripts/compare.mjs ./evidence/<ours> ./evidence/<theirs>
```

It lists identical files, word-for-word lines, headings and shared names in the code, then the names, prices and outside links that only the copy has. Read the list and strike out what honest sites share: libraries, fonts, stock pictures, common phrases. Then open the two sets of screenshots side by side and go through the odd details. A rebuild can score nothing here and still be a copy.
