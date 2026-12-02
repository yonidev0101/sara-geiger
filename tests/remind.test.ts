import { test } from 'node:test';
import assert from 'node:assert/strict';
import { canSendNow, reminderMessage } from '../src/lib/remind.ts';

// Times are given in UTC; Israel is UTC+2 in December.
test('reminders go out on weekdays at a reasonable hour', () => {
  assert.equal(canSendNow(new Date('2026-12-02T10:00:00Z')), true); // Wednesday 12:00
  assert.equal(canSendNow(new Date('2026-12-02T05:00:00Z')), false); // Wednesday 07:00
  assert.equal(canSendNow(new Date('2026-12-02T20:30:00Z')), false); // Wednesday 22:30
});

test('no reminders on Friday afternoon or on Shabbat', () => {
  assert.equal(canSendNow(new Date('2026-12-04T09:00:00Z')), true); // Friday 11:00
  assert.equal(canSendNow(new Date('2026-12-04T12:00:00Z')), false); // Friday 14:00
  assert.equal(canSendNow(new Date('2026-12-05T10:00:00Z')), false); // Saturday 12:00
  assert.equal(canSendNow(new Date('2026-12-06T10:00:00Z')), true); // Sunday 12:00
});

test('the message names a single chapter and opens it', () => {
  const m = reminderMessage('תהילים לשרה', 'abc123', [{ id: 7, name: 'פרק ג׳', parts: 1 }], true);
  assert.match(m.body, /פרק ג׳/);
  assert.equal(m.url, '/c/abc123/read/7');
});

test('several chapters lead to the campaign', () => {
  const m = reminderMessage('תהילים לשרה', 'abc123', [{ id: 1, name: 'א', parts: 1 }, { id: 2, name: 'ב', parts: 1 }], true);
  assert.match(m.body, /2 פרקים/);
  assert.equal(m.url, '/c/abc123');
});
