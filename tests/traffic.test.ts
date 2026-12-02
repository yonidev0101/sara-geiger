import { test } from 'node:test';
import assert from 'node:assert/strict';
import { classifyPath, classifySource } from '../src/lib/traffic.ts';
import { parseUa } from '../src/lib/ua.ts';

const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4 Mobile/15E148 Safari/604.1';
const ANDROID = 'Mozilla/5.0 (Linux; Android 14; SM-S918B) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Mobile Safari/537.36';
const DESKTOP = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Safari/537.36';

test('paths are sorted into page kinds, with the campaign they belong to', () => {
  assert.deepEqual(classifyPath('/'), { page: 'home', slug: null });
  assert.deepEqual(classifyPath('/c/abc123'), { page: 'campaign', slug: 'abc123' });
  assert.deepEqual(classifyPath('/c/abc123/t/55'), { page: 'take-link', slug: 'abc123' });
  assert.deepEqual(classifyPath('/c/abc123/read/55'), { page: 'reader', slug: 'abc123' });
  assert.deepEqual(classifyPath('/c/abc123/manage'), { page: 'manage', slug: 'abc123' });
  assert.equal(classifyPath('/tehillim/letters').page, 'letters');
  assert.equal(classifyPath('/tehillim/23').page, 'tehillim');
  assert.equal(classifyPath('/privacy').page, 'privacy');
});

test('a visit source comes from the link tag, the app, or the referring site', () => {
  assert.equal(classifySource('wa', null, IPHONE, false, 'site.app'), 'whatsapp');
  assert.equal(classifySource(null, 'android-app://com.whatsapp/', ANDROID, false, 'site.app'), 'whatsapp');
  assert.equal(classifySource(null, 'https://www.google.com/', DESKTOP, false, 'site.app'), 'google');
  assert.equal(classifySource(null, '', IPHONE, false, 'site.app'), 'direct');
  assert.equal(classifySource(null, '', IPHONE, true, 'site.app'), 'app');
  assert.equal(classifySource(null, 'https://site.app/c/x', IPHONE, false, 'site.app'), 'direct');
  assert.equal(classifySource(null, '', `${IPHONE} [FBAN/FBIOS]`, false, 'site.app'), 'facebook');
  assert.equal(classifySource(null, 'https://example.org/post', DESKTOP, false, 'site.app'), 'other');
});

test('user agents are read as device, system and browser; bots are recognised', () => {
  assert.deepEqual(parseUa(IPHONE), { device: 'mobile', os: 'iOS', browser: 'Safari', bot: false });
  assert.deepEqual(parseUa(ANDROID), { device: 'mobile', os: 'Android', browser: 'Chrome', bot: false });
  assert.deepEqual(parseUa(DESKTOP), { device: 'desktop', os: 'Windows', browser: 'Chrome', bot: false });
  assert.equal(parseUa('WhatsApp/2.23.20.0 A').bot, true);
  assert.equal(parseUa('Googlebot/2.1').bot, true);
  assert.equal(parseUa(null).bot, true);
});
