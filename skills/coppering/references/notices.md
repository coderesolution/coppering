# Saying who owns it

A notice doesn't stop a copier. It removes "I didn't know", and some AI tools take it into account: in our small test in December 2026, Claude's default model declined to rebuild a page with a rights notice three times out of three. It also declined twice out of three when the page only named its owner in the code. Other tools weren't tested, so don't promise it.

## In the code

```bash
node scripts/generate.mjs notice --site https://example.com --owner "Example Ltd" --terms /terms
```

This prints a comment, a `copyright` tag and a licence link for the `<head>`. If the site has structured data for its `WebSite`, add to it:

```json
"copyrightHolder": { "@id": "https://example.com/#organization" },
"license": "https://example.com/terms"
```

Use the legal name of whoever owns the work. For a client's site, that depends on the contract: ask.

`--terms` should point at a page that says what visitors may do with the content. If there isn't one, leave it out and tell the user it's worth having.

## On the page

A line in the footer is the only notice an ordinary visitor sees, such as "Design and code © 2026 Example Ltd. Not licensed for reuse or resale." It changes the design, so offer it and let the user choose. The browser console is a quieter place for the same words.

## Registered designs

In the UK, the look of web pages, interfaces and animations can be registered with the Intellectual Property Office: £60 for one design or £85 for up to ten when checked in December 2026 ([gov.uk](https://www.gov.uk/register-a-design)). It covers the look whatever the code, which is the weak spot of copyright against an AI rebuild. Timing matters once a design is public, so point the user to the official guidance or a solicitor soon rather than later.

**Never write "registered" before the registration is granted.** An application doesn't count, and in the UK a false claim is an offence. Once granted, name the number: `--registered "UK 6000001"`.
