// お知らせのスイッチ（決まり6）。src/js/notice-core.mjs はキットの写しで、中身は変えない。
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { onNoticeSwitch } from '../src/js/notice-core.mjs';

test('前に断られていたら確認を出さず、許可の手順を返す', async () => {
  let asked = 0;
  const r = await onNoticeSwitch({
    turnedOn: true,
    platform: 'web',
    openSettings: null,
    check: async () => ({ status: 'denied' }),
    request: async () => { asked += 1; return { status: 'granted' }; },
  });
  assert.equal(asked, 0);
  assert.equal(r.value, false);
  assert.equal(r.action, 'open-settings');
  assert.match(r.guide, /お知らせを受け取るには/);
  assert.match(r.guide, /許可/);
});

test('許可されたらスイッチはオン', async () => {
  let asked = 0;
  const r = await onNoticeSwitch({
    turnedOn: true,
    platform: 'web',
    check: async () => ({ status: 'default' }),
    request: async () => { asked += 1; return { status: 'granted' }; },
  });
  assert.equal(asked, 1);
  assert.deepEqual(r, { value: true, action: 'request' });
});
