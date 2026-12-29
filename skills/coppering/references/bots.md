# Turning away unwanted bots

Three groups, treated differently:

- **AI training crawlers** (GPTBot, ClaudeBot, CCBot, Bytespider, Amazonbot, meta-externalagent): turned away. This costs no search visibility.
- **Copying tools** (HTTrack, Wget): turned away.
- **Search, AI search that links back, and link previews** (Googlebot, bingbot, OAI-SearchBot, ChatGPT-User, Claude-SearchBot, PerplexityBot, LinkedInBot and so on): let in. Turning these away costs the site its visitors.

The lists are in `scripts/bots.mjs`. Names change, so check a bot you're unsure of in its owner's documentation.

Two names are settings, not visitors, so they belong in robots.txt only:

- **Applebot-Extended** turns off Apple's AI training. It's in the list.
- **Google-Extended** turns off Google's AI training, and also stops Gemini drawing on the site for its answers. It isn't in the list, for that reason. Google Search isn't affected either way ([Google](https://developers.google.com/crawling/docs/google-extended)). If the user puts "no training" first, add it.

`__usage_ai-training` in the generated file is a proposed shared opt-out ([IETF draft](https://datatracker.ietf.org/doc/draft-kelley-aipref-training-preference-signal/)). Google says it will support it in early 2027. Crawlers that don't know it ignore it.

Some owners want AI training to use their site. Say what the rule does, and ask if they haven't said.

## 1. Ask, in robots.txt

```bash
node scripts/generate.mjs robots --site https://example.com --owner "Example Ltd"
```

Merge it with the rules already there. A bot obeys only the group that names it, so if the site lists a bot elsewhere in the file, change that group and don't add a second. The large crawlers obey this. So do HTTrack and Wget, unless told not to.

## 2. Refuse, at the edge

A rule in front of the site refuses the same names for real. Leave `/robots.txt` open, so they can still read why.

**Cloudflare,** any plan: Security › Security rules › Create custom rule, action Block, with the expression from:

```bash
node scripts/generate.mjs cloudflare --site https://example.com
```

- It covers the main domain and `www`. Anything else on the zone stays as it was.
- Don't use the one-click "Block AI bots" or set AI training to Block without reading what each does today: when checked in December 2026, that setting could also stop crawlers that serve search.
- It takes about a minute to reach everywhere. Test after that.

**nginx:** `generate.mjs nginx`. **Vercel and Netlify:** a firewall rule on the same user agents, or middleware if the plan has none.

**In the app** works only where its code runs before the cache, as Next's `proxy.ts` does (`nextjs.md`). In WordPress a cached page never runs PHP, so it doesn't.

## Check

Run `scripts/check.mjs`. It visits under each bot's name and lists who got in. That proves the rule by name only, not with the real crawlers.

## What this can't do

It stops bots that say who they are. A copier who sends a normal browser's name gets in, and so does an AI agent working in someone's own browser. Rate limits slow a crawl down. Stronger bot protection exists, but it challenges real people too.
