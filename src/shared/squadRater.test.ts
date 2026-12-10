import test from 'node:test';
import assert from 'node:assert/strict';
import { buildMegaAuctionPool, buildRetainedPlayersMap } from './playerPool';
import { ratePlayingXI, suggestBestPlayingXI } from './squadRater';

test('Every player in Mega pool includes enriched career telemetry (roleTag, stats, formerFranchiseId on stars)', () => {
  const megaPool = buildMegaAuctionPool();
  const sampleStar = megaPool.find((p) => p.formerFranchiseId !== undefined);
  assert.ok(sampleStar, 'Expected released star with formerFranchiseId in Mega pool');
  assert.ok(sampleStar.roleTag && sampleStar.roleTag.length > 0);
  assert.ok(sampleStar.battingPosition && sampleStar.battingPosition.length > 0);
  assert.ok(typeof sampleStar.strikeRate === 'number' || typeof sampleStar.economy === 'number');
});

test('suggestBestPlayingXI selects up to 11 starters respecting <= 4 overseas limit plus Impact Sub', () => {
  const retained = buildRetainedPlayersMap();
  const miRoster = retained.MI;
  // Supplement with Mega stars to ensure >= 14 players including > 4 overseas
  const mega = buildMegaAuctionPool();
  const extraOverseas = mega.filter((p) => p.isOverseas).slice(0, 6);
  const fullRoster = [...miRoster, ...extraOverseas];

  const { xiIds, impactPlayerId } = suggestBestPlayingXI(fullRoster, 4);
  assert.equal(xiIds.length, 11);
  assert.ok(impactPlayerId !== null);
  assert.equal(xiIds.includes(impactPlayerId), false);

  const byId = new Map(fullRoster.map((p) => [p.id, p]));
  const xiPlayers = xiIds.map((id) => byId.get(id)!);
  const overseasCount = xiPlayers.filter((p) => p.isOverseas).length;
  assert.ok(overseasCount <= 4, `Expected <= 4 overseas in XI, got ${overseasCount}`);

  const impact = impactPlayerId ? byId.get(impactPlayerId) ?? null : null;
  const rating = ratePlayingXI(xiPlayers, impact);
  assert.ok(rating.overallScore >= 6.5 && rating.overallScore <= 10);
  assert.equal(rating.overseasInXi, overseasCount);
  assert.ok(rating.projectedTotal >= 170);
});

test('ratePlayingXI penalizes missing wicketkeeper, excess overseas, or incomplete XI', () => {
  const emptyReport = ratePlayingXI([], null);
  assert.equal(emptyReport.overallScore, 1.0);
  assert.equal(emptyReport.grade, 'Incomplete Squad');

  const mega = buildMegaAuctionPool();
  const elevenOverseasBatters = mega.filter((p) => p.isOverseas && p.role === 'BAT').slice(0, 11);
  const skewed = ratePlayingXI(elevenOverseasBatters, null);
  assert.equal(skewed.hasKeeper, false);
  assert.ok(skewed.overseasInXi > 4);
  assert.ok(skewed.weaknesses.some((w) => /overseas/i.test(w)));
  assert.ok(skewed.weaknesses.some((w) => /wicketkeeper/i.test(w)));
});
