/**
 * Browser journey for the acceptance tasks, driven through the real UI.
 * Requires the API on :4000 and the web app on :3000, plus a Chrome/Chromium binary.
 *
 *   CHROME_PATH=/usr/bin/google-chrome DINER=A SHOTS=./e2e/shots npx tsx e2e/journey.ts
 *
 * Uses synthetic diners only. Prints PASS/FAIL lines and saves screenshots.
 */
import { chromium, type Page } from 'playwright-core';
import { mkdirSync } from 'node:fs';
import { CONTRASTS, CUISINE_CHOICES, FOOD_ITEMS } from '@paliato/shared-types';
import { DINER_A, DINER_B } from '../../api/src/fixtures/diners';

const BASE = process.env.WEB_URL ?? 'http://localhost:3000';
const SHOTS = process.env.SHOTS ?? './e2e/shots';
const WHO = (process.env.DINER ?? 'A').toUpperCase();
const diner = WHO === 'B' ? DINER_B : DINER_A;
const WIDTH = Number(process.env.WIDTH ?? 390);
mkdirSync(SHOTS, { recursive: true });

let failures = 0;
const results: string[] = [];
function check(name: string, ok: boolean, detail = '') {
  results.push(`${ok ? 'PASS' : 'FAIL'}  ${name}${ok || !detail ? '' : `  (${detail})`}`);
  if (!ok) failures++;
  console.log(results[results.length - 1]);
}
const shot = (p: Page, name: string, full = true) => p.screenshot({ path: `${SHOTS}/${WHO.toLowerCase()}-${WIDTH}-${name}.png`, fullPage: full });
const REACT_LABEL: Record<string, string> = { love: 'Love', like: 'Like', meh: 'Meh', dislike: 'Dislike', untried: 'Not tried' };
const STYLE_LABEL: Record<string, Record<string, string>> = {
  adventurousness: { familiar: 'Pick what I know I like', 'one-new-thing': 'Want one new idea', adventurous: 'Order the thing I have never heard of' },
  refinement: { rustic: 'Simple and casual', both: 'Either', refined: 'Polished and formal' },
  complexity: { simple: 'A few things done well', balanced: 'Somewhere between', layered: 'Layered and complex' },
  social: { solo: 'Alone', small: 'With one or two', big: 'With a group' },
  ritual: { ritual: 'A ritual', both: 'Both', spontaneous: 'Spontaneous' },
  pace: { quick: 'Quick', lingering: 'Long and lingering' },
};
const CONF_LABEL: Record<string, string> = { beginner: 'Just starting', comfortable: 'Comfortable', confident: 'Confident', expert: 'Very experienced' };

async function main() {
  const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH ?? '/usr/bin/google-chrome', args: ['--no-sandbox'] });
  const ctx = await browser.newContext({ viewport: { width: WIDTH, height: WIDTH < 500 ? 844 : 900 }, deviceScaleFactor: 1 });
  const page = await ctx.newPage();
  const consoleErrors: string[] = [];
  page.on('console', (m) => m.type() === 'error' && consoleErrors.push(m.text()));
  page.on('pageerror', (e) => consoleErrors.push(e.message));

  await page.goto(BASE + '/');
  await page.getByRole('link', { name: 'Create your Taste Genome' }).waitFor();
  await shot(page, '01-welcome');
  await page.getByRole('link', { name: 'Create your Taste Genome' }).click();
  const email = `diner-${WHO.toLowerCase()}-${Date.now()}@example.test`;
  await page.getByLabel('First name').fill(`Diner ${WHO}`);
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Password').fill('test-password-123');
  await page.getByRole('button', { name: 'Continue' }).click();
  await page.waitForURL('**/onboarding');

  // Step 1: boundaries
  await page.getByRole('button', { name: 'No allergies' }).click();
  await page.getByRole('button', { name: 'No restrictions' }).click();
  await shot(page, '02-onboarding-boundaries');
  await page.getByRole('button', { name: 'Continue' }).click();
  // Step 2: foods
  for (const f of FOOD_ITEMS) {
    const r = diner.foods[f.id];
    if (!r) continue;
    await page.locator('fieldset', { hasText: f.label }).getByRole('radio', { name: REACT_LABEL[r], exact: true }).click();
  }
  await shot(page, '03-onboarding-foods', false);
  await page.getByRole('button', { name: 'Continue' }).click();
  // Step 3: contrasts
  for (const c of CONTRASTS) {
    const a = diner.contrasts[c.id];
    if (!a) continue;
    const name = a === 'a' ? c.a.label : a === 'b' ? c.b.label : a === 'both' ? 'Both' : a === 'depends' ? 'Depends' : 'Not sure';
    await page.locator('fieldset', { hasText: c.question }).getByRole('radio', { name, exact: true }).click();
  }
  await page.getByRole('button', { name: 'Continue' }).click();
  // Step 4: cuisines
  const love = page.locator('fieldset', { has: page.locator('legend', { hasText: /^Love$/ }) });
  for (const slug of diner.cuisinesLoved) await love.getByRole('button', { name: CUISINE_CHOICES.find((c) => c.slug === slug)!.label, exact: true }).click();
  const curious = page.locator('fieldset', { has: page.locator('legend', { hasText: 'Curious about' }) });
  for (const slug of diner.cuisinesCurious) await curious.getByRole('button', { name: CUISINE_CHOICES.find((c) => c.slug === slug)!.label, exact: true }).click();
  await shot(page, '04-onboarding-cuisines', false);
  await page.getByRole('button', { name: 'Continue' }).click();
  // Step 5: style
  for (const [k, v] of Object.entries(diner.style)) {
    if (typeof v !== 'string' || !STYLE_LABEL[k]) continue;
    await page.getByRole('radio', { name: STYLE_LABEL[k][v], exact: true }).first().click();
  }
  await page.getByRole('button', { name: 'Continue' }).click();
  // Step 6: cooking
  await page.getByRole('radio', { name: CONF_LABEL[diner.cooking.confidence ?? 'comfortable'], exact: true }).click();
  await page.getByRole('radio', { name: `${diner.cooking.weeknightMinutes ?? 25} min`, exact: true }).click();
  await page.getByRole('button', { name: 'Build my Taste Genome' }).click();
  await page.getByText('Here is what we heard.').waitFor().catch(async (e) => { await shot(page, 'debug-reveal'); console.log(await page.innerText('body')); throw e; });
  const identity = await page.locator('section[aria-label="Culinary Identity"] div').nth(1).innerText();
  check('Taste Genome revealed with identity', identity.length > 3, identity);
  await shot(page, '05-genome-reveal');
  await page.getByRole('button', { name: 'That sounds right' }).click();
  await page.waitForURL('**/home');
  await page.getByText('Today’s Taste Reflection').waitFor();
  const homeText = (await page.innerText('body')).toLowerCase();
  check('Home has two genome cards, moods, reflection', homeText.includes('culinary identity') && homeText.includes('flavour genome') && homeText.includes('tonight feels like') && homeText.includes('today’s taste reflection'));
  check('Home has no "Tonight For You" or "Discovery Preview"', !/Tonight For You|Discovery Preview/i.test(homeText));
  await shot(page, '06-home');

  // Acceptance cooking task
  await page.getByRole('button', { name: 'Fridge' }).click();
  await page.getByLabel('Add ingredients').fill('courgettes, eggs, lemon, bread, olive oil, salt');
  await page.getByRole('button', { name: 'Add', exact: true }).click();
  await page.getByRole('radio', { name: 'Only what I have' }).click();
  await page.getByRole('radio', { name: '25 min' }).click();
  await shot(page, '07-fridge', false);
  await page.getByRole('button', { name: 'Find a recipe' }).click();
  await page.waitForURL('**/recipe/*');
  await page.getByRole('heading', { level: 1 }).waitFor();
  const recipeTitle = await page.getByRole('heading', { level: 1 }).innerText();
  const recipeUrl = page.url();
  check('Fridge recipe generated', !!recipeTitle, recipeTitle);
  const ingText = await page.locator('ul').first().innerText();
  check('Fridge recipe uses only what was listed (plus salt/pepper/water)', ingText.split('\n').every((l) => /courgette|egg|lemon|bread|olive oil|salt|pepper|water/i.test(l)), ingText);
  await shot(page, '08-recipe');
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await page.getByText(/Saved\. It will open exactly like this/).waitFor();
  await page.getByRole('button', { name: 'Shopping list' }).click();
  await page.getByRole('button', { name: 'Add selected' }).click();
  await page.getByText(/Added \d+ item|Already on your list/).waitFor();

  // Cook Mode → log → follow-up → learning
  await page.getByRole('link', { name: 'Start Cook Mode' }).click();
  await page.waitForURL('**/cook');
  await shot(page, '09-cook-mode', false);
  for (let i = 0; i < 20; i++) {
    const next = page.getByRole('button', { name: /Next step|Finish/ });
    if (!(await next.count())) break;
    await next.click();
  }
  await page.getByRole('button', { name: 'Log this meal' }).click();
  await page.getByRole('radio', { name: 'Loved it' }).click();
  await page.getByRole('button', { name: 'Log meal' }).click();
  await page.getByLabel(/What made it work for you\?/).fill(WHO === 'B' ? 'Loved the browned edges but it needed more spice' : 'Loved the sharp lemon but it was a bit too rich');
  await shot(page, '10-follow-up', false);
  await page.getByRole('button', { name: 'Tell Paliato' }).click();
  await page.getByText('What Paliato learned').waitFor();
  const learnedText = await page.locator('[role="dialog"]').innerText();
  check('Learning shown after one answer', /↑|↓/.test(learnedText), learnedText);
  await shot(page, '11-learned', false);
  await page.getByRole('button', { name: 'Done' }).click();

  // Eat out: Monaco, dinner for two at 20:00, ≤ €50 pp
  await page.goto(BASE + '/discover');
  await page.getByLabel('City or town').fill('Monaco');
  await page.getByRole('option').first().click();
  await page.getByLabel('Time', { exact: true }).fill('20:00');
  await page.getByLabel('People').fill('2');
  await page.getByLabel('Budget per person (€)').fill('50');
  await page.getByRole('radio', { name: 'Date' }).click();
  await shot(page, '12-discover-form', false);
  await page.getByRole('button', { name: /Find places in Monaco/ }).click();
  await page.waitForURL('**/discover/s/*');
  await page.getByText(/our first choice for you/i).waitFor();
  const resultsText = await page.innerText('body');
  check('Monaco results have a clear first choice with reasons', /our first choice for you/i.test(resultsText));
  check('Monaco shortfall offers neighbours', /Include Beausoleil/.test(resultsText) && /Include Cap-d.Ail/.test(resultsText));
  check('No place outside Monaco shown by default', !/In Beausoleil|In Cap-d.Ail/.test(resultsText));
  await shot(page, '13-discover-results');
  const firstNames = await page.locator('article').evaluateAll((els) => els.map((e) => e.getAttribute('aria-label')));
  await page.getByRole('button', { name: 'Show me different restaurants' }).click();
  await page.waitForTimeout(600);
  const nextNames = await page.locator('article').evaluateAll((els) => els.map((e) => e.getAttribute('aria-label')));
  check('Show Me Different shows unseen places', nextNames.length > 0 && nextNames.every((n) => !firstNames.includes(n)), JSON.stringify({ firstNames, nextNames }));
  await page.getByRole('button', { name: 'New search' }).click();
  await page.goBack();
  await page.locator('article').first().click();
  await page.waitForURL('**/place/*');
  await page.getByText('Why it fits you').waitFor();
  const placeText = await page.innerText('body');
  check('Place page shows guidance', /On the menu|What to look for/.test(placeText));
  await shot(page, '14-place');
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await page.getByText('Saved.').waitFor();

  // Sign out, sign in, reopen saved recipe
  await page.goto(BASE + '/profile');
  await page.getByRole('button', { name: 'Sign out' }).click();
  await page.waitForURL(BASE + '/');
  const leaked = await page.evaluate(() => Object.keys(localStorage).filter((k) => k !== 'paliato-user'));
  check('Sign-out leaves no personal data in the browser', leaked.length === 0, leaked.join(','));
  await page.goto(BASE + '/login');
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Password').fill('test-password-123');
  await page.getByRole('button', { name: 'Sign in' }).click();
  await page.waitForURL('**/home');
  await page.getByText('Today’s Taste Reflection').waitFor();
  const homeAfter = (await page.innerText('body')).toLowerCase();
  check('Home shows what was learned on return', homeAfter.includes('what paliato learned'));
  await shot(page, '15-home-return');
  await page.goto(BASE + '/saved');
  await page.getByRole('link', { name: recipeTitle, exact: true }).click();
  await page.waitForURL(recipeUrl);
  const reopened = await page.getByRole('heading', { level: 1, name: recipeTitle, exact: true }).waitFor({ timeout: 10000 }).then(() => true, () => false);
  check('Saved recipe reopens by stable id after sign-in', reopened);
  await shot(page, '16-saved-reopen', false);

  check('No console errors', consoleErrors.length === 0, consoleErrors.slice(0, 3).join(' | '));
  await browser.close();
  console.log(`\n${results.length - failures}/${results.length} browser checks passed (${WHO}, ${WIDTH}px)`);
  process.exit(failures ? 1 : 0);
}

main().catch((e) => {
  console.error(e);
  process.exit(2);
});
