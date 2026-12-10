import test from 'node:test';
import assert from 'node:assert/strict';
import { buildRoomInviteUrl, sanitizeShareOrigin } from './shareLink';

test('sanitizeShareOrigin strips placeholders and AI Studio wrapper domains', () => {
  assert.equal(sanitizeShareOrigin('MY_APP_URL'), null);
  assert.equal(sanitizeShareOrigin('https://aistudio.google.com/apps/drive/123'), null);
  assert.equal(
    sanitizeShareOrigin('https://ais-pre-example.asia-northeast1.run.app/some/path'),
    'https://ais-pre-example.asia-northeast1.run.app'
  );
  assert.equal(
    sanitizeShareOrigin('https://iplauction.example.com'),
    'https://iplauction.example.com'
  );
});

test('buildRoomInviteUrl builds clean direct room invite links', () => {
  assert.equal(
    buildRoomInviteUrl('lgnd27', 'https://iplauction.example.com'),
    'https://iplauction.example.com/?room=LGND27'
  );
  assert.equal(
    buildRoomInviteUrl('zn6v2x', 'https://aistudio.google.com', 'http://localhost:3000'),
    'http://localhost:3000/?room=ZN6V2X'
  );
});
