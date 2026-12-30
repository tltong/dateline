import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const read = path => readFileSync(new URL('../public/' + path, import.meta.url));
test('sign-up promotion has distinct responsive images following intro and before account controls', () => {
  const html = read('features/accounts/onboarding/pages/sign-in/sign-in.html').toString();
  const css = read('features/accounts/onboarding/pages/sign-in/signup-promotion.css').toString();
  assert.match(html, /sign-in-hero-column[\s\S]*data-open-promo-video[\s\S]*<picture class="signup-promotion">[\s\S]*<source media="\(max-width: 900px\)" srcset="\/assets\/images\/seven-for-two-signup-mobile.webp"[\s\S]*<img src="\/assets\/images\/seven-for-two-signup.webp"[\s\S]*alt="[^"]*chance to win[^"]*Sign up now to claim your spot[^"]*"[\s\S]*class="sign-in-card"[\s\S]*class="auth-modes"/);
  assert.match(css, /\.signup-promotion img\s*\{[^}]*width: 100%;[^}]*height: auto;/);
  assert.match(css, /@media \(max-width: 900px\)[\s\S]*\.sign-in-layout \.sign-in-card\s*\{[^}]*margin: 0 auto;/);
  for(const name of ['seven-for-two-signup.webp','seven-for-two-signup-mobile.webp']) {
    const bytes = read('assets/images/' + name);
    assert.equal(bytes.subarray(8,12).toString(), 'WEBP');
    assert.ok(bytes.length < 250000);
  }
});
