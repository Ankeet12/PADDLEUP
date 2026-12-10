import assert from 'node:assert/strict';
import test from 'node:test';
import { containsProfanity, isSwearToken, splitProfanitySegments } from './profanityFilter.ts';

test('splitProfanitySegments flags common English and IPL/Hindi swears while preserving surrounding text', () => {
  const segments = splitProfanitySegments('What a bullshit bid, fuck off!');
  const profane = segments.filter((s) => s.isProfane).map((s) => s.text);
  assert.deepEqual(profane, ['bullshit', 'fuck']);
  assert.equal(segments.map((s) => s.text).join(''), 'What a bullshit bid, fuck off!');

  const hindi = splitProfanitySegments('Arre chutiya mat ban, bhosdike');
  assert.deepEqual(
    hindi.filter((s) => s.isProfane).map((s) => s.text),
    ['chutiya', 'bhosdike']
  );
});

test('isSwearToken detects leetspeak, asterisk masking, and repeated letters', () => {
  assert.equal(isSwearToken('f*ck'), true);
  assert.equal(isSwearToken('sh!t'), true);
  assert.equal(isSwearToken('fuuuuck'), true);
  assert.equal(isSwearToken('b1tch'), true);
  assert.equal(isSwearToken('a$$hole'), true);
});

test('profanity filter avoids false positives on normal cricket & English words', () => {
  const safeTexts = [
    'Pass on David Miller at 2 Cr',
    'Classic cover drive from Rohit Sharma!',
    'Hello everyone, ready for the Mega Auction?',
    'Great assistant coach pick',
    'Ravichandran Ashwin and Hardik Pandya',
    'Swap + 2.5 Cr cash for Ruturaj Gaikwad',
  ];
  for (const sample of safeTexts) {
    assert.equal(containsProfanity(sample), false, `Unexpected profanity match in: ${sample}`);
  }
});
