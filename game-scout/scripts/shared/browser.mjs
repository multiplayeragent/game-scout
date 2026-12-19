// Playwright's Chromium, if installed: it is optional (a big download), so callers get null without it.
// Tried as an ESM import first, then require (which also honors NODE_PATH). To add it, in this scripts folder:
//   npm i playwright && npx playwright install chromium
import { createRequire } from 'node:module';

let pw;
export async function chromium() {
  if (pw === undefined) {
    try { pw = (await import('playwright')).chromium; }
    catch { try { pw = createRequire(import.meta.url)('playwright').chromium; } catch { pw = null; } }
  }
  return pw;
}
export const BROWSER_HINT = 'in the skill\'s scripts folder run `npm i playwright && npx playwright install chromium`, then run this again.';
