// Saves the rendered DOM of a page with a locally installed Chrome.
// Needed for sites that answer curl with a JavaScript challenge (EUR-Lex sits behind AWS WAF)
// or that complete the page client-side (Basel Framework on bis.org).
//
// Usage: node scripts/fetch-page.mjs <url> <outfile>      (needs the `playwright-core` package)
import { writeFile } from 'node:fs/promises';
import { chromium } from 'playwright-core';

const [url, out] = process.argv.slice(2);
if (!url || !out) {
  console.error('Usage: node scripts/fetch-page.mjs <url> <outfile>');
  process.exit(1);
}
const browser = await chromium.launch({ channel: 'chrome', headless: true });
const page = await (await browser.newContext({ locale: 'en-GB' })).newPage();
const response = await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 90_000 });
// A WAF challenge reloads the page once solved: wait for real content.
for (let i = 0; i < 30 && (await page.content()).length < 5000; i++) await page.waitForTimeout(1000);
await page.waitForLoadState('load', { timeout: 60_000 }).catch(() => undefined);
const html = await page.content();
await writeFile(out, html);
console.log(
  JSON.stringify({ url: page.url(), status: response?.status(), bytes: html.length, title: await page.title() }),
);
await browser.close();
