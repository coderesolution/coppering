// Who is asked to stay away, and who must still get in. Checked December 2026: names change, so check each owner's docs.

/** Crawlers that collect pages to train AI models. Blocking them costs no search visibility. */
export const TRAINING_BOTS = ["Amazonbot", "Bytespider", "CCBot", "ClaudeBot", "GPTBot", "meta-externalagent"];

/** Named in robots.txt only: this is a setting its owner's search crawler reads, never a visitor you could block. */
export const ROBOTS_ONLY = ["Applebot-Extended"];

/** Programs that save a whole site. */
export const SITE_COPIERS = ["HTTrack", "Wget"];

/** Search, AI search that links back, and link previews. Blocking any of these costs you visitors. */
export const WELCOME_BOTS = [
  "Googlebot", "bingbot", "Applebot", "DuckDuckBot", "OAI-SearchBot", "ChatGPT-User", "Claude-SearchBot", "Claude-User",
  "PerplexityBot", "facebookexternalhit", "LinkedInBot", "Slackbot", "Twitterbot", "WhatsApp",
];

export const BLOCKED_VISITORS = [...TRAINING_BOTS, ...SITE_COPIERS];
