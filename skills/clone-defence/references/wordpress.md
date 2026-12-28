# WordPress

Everything is in one plugin: `assets/wordpress/clone-defence/`. It needs no build and calls no outside service.

1. Look for an SEO plugin and a security plugin first. If either already writes robots.txt rules for AI bots, tell the user which lines will appear twice.
2. Copy the folder to `wp-content/plugins/` (or commit it there, if the site is deployed from git) and activate it.
3. In **Settings › Clone Defence**, set where alarms go, the owner's legal name and the terms page.
4. Clear the page cache and any CDN, so stored pages pick up the script.
5. Run `scripts/check.mjs` on the live site.

It adds the alarm, the notice in the code and the robots.txt rules, and lists the copies reported.

- **Emails don't arrive:** `wp_mail` needs a working mailer. The settings page says when one failed.
- **A robots.txt file in the site's folder** wins over WordPress. The settings page warns about it; merge the rules by hand.
- **The REST API is closed to visitors:** some security plugins do this. Allow `clone-defence/v1/seen`.
- **JavaScript optimisers:** the script carries `data-no-optimize`, `data-no-defer` and `data-cfasync="false"`. If a plugin still delays it, exclude it there.
- **A staging copy on your host's domain** raises the alarm. Add its domain under "Other domains of yours", or use the `clone_defence_ignore_hosts` filter.
- **Refusing bots** belongs in front of WordPress, because a cached page never runs PHP. See `bots.md`.
