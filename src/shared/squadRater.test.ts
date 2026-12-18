import test from 'node:test';
import assert from 'node:assert/strict';
import { buildMegaAuctionPool, buildMiniAuctionPool, buildRetainedPlayersMap } from './playerPool';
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

test('Suryakumar Yadav and David Miller never open when natural openers are available', () => {
  const retained = buildRetainedPlayersMap();
  const mini = buildMiniAuctionPool();
  const miller = mini.find((p) => p.name === 'David Miller')!;
  const deKock = mini.find((p) => p.name === 'Quinton de Kock')!;
  const faf = mini.find((p) => p.name === 'Faf du Plessis')!;
  const shaw = mini.find((p) => p.name === 'Prithvi Shaw')!;
  assert.ok(miller && deKock && faf && shaw);

  // Roster containing high-pedigree middle order/finishers (SKY, Miller, Tilak, Hardik) + natural openers
  const roster = [...retained.MI, miller, deKock, faf, shaw];
  const { xiIds } = suggestBestPlayingXI(roster, 4);
  assert.equal(xiIds.length, 11);

  const byId = new Map(roster.map((p) => [p.id, p]));
  const xiPlayers = xiIds.map((id) => byId.get(id)!);
  const openerNames = [xiPlayers[0].name, xiPlayers[1].name];

  assert.equal(
    openerNames.includes('Suryakumar Yadav'),
    false,
    `Expected Suryakumar Yadav not to open, got openers: ${openerNames.join(', ')}`
  );
  assert.equal(
    openerNames.includes('David Miller'),
    false,
    `Expected David Miller not to open, got openers: ${openerNames.join(', ')}`
  );
  assert.ok(
    /opener/i.test(xiPlayers[0].battingPosition ?? '') &&
      /opener/i.test(xiPlayers[1].battingPosition ?? ''),
    `Expected natural openers in #1 and #2, got ${xiPlayers[0].name} (${xiPlayers[0].battingPosition}) & ${xiPlayers[1].name} (${xiPlayers[1].battingPosition})`
  );

  // Bowlers should bat at the lower order (#8-#11)
  const skyIdx = xiPlayers.findIndex((p) => p.name === 'Suryakumar Yadav');
  assert.ok(skyIdx >= 2 && skyIdx <= 4, `Expected SKY at #3-#5, got #${skyIdx + 1}`);
  const millerIdx = xiPlayers.findIndex((p) => p.name === 'David Miller');
  if (millerIdx !== -1) {
    assert.ok(millerIdx >= 3 && millerIdx <= 6, `Expected Miller at #4-#7, got #${millerIdx + 1}`);
  }
  const bumrahIdx = xiPlayers.findIndex((p) => p.name === 'Jasprit Bumrah');
  assert.ok(bumrahIdx >= 7, `Expected Bumrah at #8+, got #${bumrahIdx + 1}`);
});

test('suggestBestPlayingXI puts natural openers in slots #1 and #2 across all 10 retained squads with >=2 openers', () => {
  const retained = buildRetainedPlayersMap();
  for (const [fid, squad] of Object.entries(retained)) {
    const { xiIds } = suggestBestPlayingXI(squad, 4);
    const byId = new Map(squad.map((p) => [p.id, p]));
    const xi = xiIds.map((id) => byId.get(id)!);
    const openerCount = squad.filter((p) => /opener/i.test(p.battingPosition ?? '')).length;
    if (openerCount >= 2) {
      assert.ok(
        /opener/i.test(xi[0].battingPosition ?? '') &&
          /opener/i.test(xi[1].battingPosition ?? ''),
        `[${fid}] Expected natural openers in #1 & #2, got ${xi[0].name} (${xi[0].battingPosition}) and ${xi[1].name} (${xi[1].battingPosition})`
      );
    }
    const overseasCount = xi.filter((p) => p.isOverseas).length;
    assert.ok(overseasCount <= 4, `[${fid}] Overseas limit exceeded: ${overseasCount}`);
  }
});

test('ratePlayingXI penalizes placing a non-opener finisher in opening slot', () => {
  const retained = buildRetainedPlayersMap();
  const mini = buildMiniAuctionPool();
  const miller = mini.find((p) => p.name === 'David Miller')!;
  const roster = [...retained.MI, miller];
  const { xiIds, impactPlayerId } = suggestBestPlayingXI(roster, 4);
  const byId = new Map(roster.map((p) => [p.id, p]));
  const optimalXi = xiIds.map((id) => byId.get(id)!);
  const impact = impactPlayerId ? byId.get(impactPlayerId) ?? null : null;

  const optimalRating = ratePlayingXI(optimalXi, impact);
  assert.ok(
    optimalRating.strengths.some((s) => /natural opening pair/i.test(s)),
    'Expected natural opening pair strength'
  );

  // Move Suryakumar Yadav (No. 3–4) into slot #1 and push opener down
  const skyIdx = optimalXi.findIndex((p) => p.name === 'Suryakumar Yadav');
  const misordered = [...optimalXi];
  const [sky] = misordered.splice(skyIdx, 1);
  misordered.unshift(sky);
  const misorderedRating = ratePlayingXI(misordered, impact);
  assert.ok(
    misorderedRating.weaknesses.some((w) => /non-opener/i.test(w)),
    'Expected non-opener weakness when SKY opens'
  );
  assert.ok(
    misorderedRating.overallScore <= optimalRating.overallScore,
    'Expected misordered XI to score <= optimal XI'
  );
});
