import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const html = readFileSync(new URL('../src/lp/index.html', import.meta.url), 'utf8');
const hero = html.match(/<section class="lp-hero"[\s\S]*?<\/section>/)[0];

test('LP first view shows what the app does in four cards that link to the real screens', () => {
  for (const href of ['../check/', '../', '../shelf/']) assert.ok(hero.includes(`class="lp-fv__card`) && hero.includes(`href="${href}"`), href);
  assert.equal((hero.match(/class="lp-fv__card /g) || []).length, 5); // 4枚 + アプリ内の差し替え1枚
  assert.match(hero, /id="lp-title"/);
});

test('LINE card is browser-only; the app shell gets a non-commercial card instead', () => {
  assert.match(hero, /<li data-lp-web-only hidden><a class="lp-fv__card lp-fv__card--line"/);
  assert.match(hero, /<li data-lp-app-only><a class="lp-fv__card lp-fv__card--garden"/);
});

test('first view makes no price, weight-loss or effect promises and says the visuals are illustrative', () => {
  assert.doesNotMatch(hero, /円|痩せ|やせ|体重|若返|効果があ|はろりん/);
  assert.match(hero, /説明用のイメージ/);
  assert.match(hero, /診断や治療のためのアプリではありません/);
});
