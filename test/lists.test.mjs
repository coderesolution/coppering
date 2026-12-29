import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { ROBOTS_ONLY, SITE_COPIERS, TRAINING_BOTS } from "../skills/coppering/scripts/bots.mjs";

test("the WordPress plugin turns away the same bots as the scripts", () => {
  const php = readFileSync(new URL("../skills/coppering/assets/wordpress/coppering/coppering.php", import.meta.url), "utf8");
  const list = (name) => [...php.match(new RegExp(`const ${name}\\s*= array\\(([^)]*)\\)`))[1].matchAll(/'([^']+)'/g)].map(([, bot]) => bot);
  assert.deepEqual(list("TRAINING"), [...TRAINING_BOTS, ...ROBOTS_ONLY]);
  assert.deepEqual(list("COPIERS"), SITE_COPIERS);
});
