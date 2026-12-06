import assert from 'node:assert/strict';
import test from 'node:test';
import { createGroupToken, verifyGroupToken, verifyJoinPin } from './syncAuth.js';

const secret = 'test-secret-that-is-long-enough-for-sync-auth';

test('group tokens retain the configured SHG scope and expire', () => {
  const now = Date.UTC(2026, 11, 6);
  const token = createGroupToken({ groupId: 1, shgCode: '123456' }, secret, now);

  assert.deepEqual(verifyGroupToken(token, secret, now), {
    groupId: 1,
    shgCode: '123456',
    iat: Math.floor(now / 1000),
    exp: Math.floor(now / 1000) + 60 * 60 * 24 * 30
  });
  assert.equal(verifyGroupToken(token, 'another-long-secret-that-is-not-the-key', now), null);
  assert.equal(verifyGroupToken(token, secret, now + 31 * 24 * 60 * 60 * 1000), null);
});

test('join PIN validation accepts only matching 6-12 digit values', () => {
  assert.equal(verifyJoinPin('123456', '123456'), true);
  assert.equal(verifyJoinPin('1234567', '123456'), false);
  assert.equal(verifyJoinPin('12345x', '12345x'), false);
  assert.equal(verifyJoinPin('123456', '12345'), false);
});
