import test from 'node:test';
import assert from 'node:assert/strict';
import { buildMegaAuctionPool, buildMiniAuctionPool, buildRetainedPlayersMap } from './playerPool';
import { EVALUATION_CRITERIA, ratePlayingXI, suggestBestPlayingXI } from './squadRater';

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
  // Supplement with Mega stars to ensure >= 15 players including both overseas (> 4) and domestic bench depth
  const mega = buildMegaAuctionPool();
  const extraOverseas = mega.filter((p) => p.isOverseas).slice(0, 6);
  const extraDomestic = mega.filter((p) => !p.isOverseas).slice(0, 3);
  const fullRoster = [...miRoster, ...extraOverseas, ...extraDomestic];

  const { xiIds, impactPlayerId, impactBatSecondId, impactBowlSecondId } = suggestBestPlayingXI(
    fullRoster,
    4
  );
  assert.equal(xiIds.length, 11);
  assert.ok(impactPlayerId !== null);
  assert.ok(impactBatSecondId !== null);
  assert.ok(impactBowlSecondId !== null);
  assert.equal(xiIds.includes(impactPlayerId), false);
  assert.notEqual(impactBatSecondId, impactBowlSecondId);

  const byId = new Map(fullRoster.map((p) => [p.id, p]));
  const xiPlayers = xiIds.map((id) => byId.get(id)!);
  const overseasCount = xiPlayers.filter((p) => p.isOverseas).length;
  assert.ok(overseasCount <= 4, `Expected <= 4 overseas in XI, got ${overseasCount}`);

  const impactBat = byId.get(impactBatSecondId!) ?? null;
  const impactBowl = byId.get(impactBowlSecondId!) ?? null;
  if (overseasCount >= 4) {
    assert.equal(impactBat?.isOverseas, false);
    assert.equal(impactBowl?.isOverseas, false);
  }
  const rating = ratePlayingXI(xiPlayers, impactBat, impactBowl);
  assert.ok(rating.overallScore >= 6.5 && rating.overallScore <= 10);
  assert.equal(rating.overseasInXi, overseasCount);
  assert.ok(rating.projectedTotal >= 170);

  // When XI already has 4 OS and only OS players remain on the bench, auto-picker must not assign illegal OS subs
  const osOnlyBenchRoster = [...miRoster, ...extraOverseas];
  const strictResult = suggestBestPlayingXI(osOnlyBenchRoster, 4);
  assert.equal(strictResult.xiIds.length, 11);
  assert.equal(strictResult.impactBatSecondId, null);
  assert.equal(strictResult.impactBowlSecondId, null);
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

test('ratePlayingXI neglects listed battingPosition so moving Sunil Narine or SKY keeps rating identical', () => {
  const retained = buildRetainedPlayersMap();
  const mini = buildMiniAuctionPool();
  const miller = mini.find((p) => p.name === 'David Miller')!;
  const roster = [...retained.MI, miller];
  const { xiIds, impactPlayerId } = suggestBestPlayingXI(roster, 4);
  const byId = new Map(roster.map((p) => [p.id, p]));
  const optimalXi = xiIds.map((id) => byId.get(id)!);
  const impact = impactPlayerId ? byId.get(impactPlayerId) ?? null : null;

  const optimalRating = ratePlayingXI(optimalXi, impact);

  // Move Suryakumar Yadav (No. 3–4) into slot #1 and verify zero position penalty
  const skyIdx = optimalXi.findIndex((p) => p.name === 'Suryakumar Yadav');
  const reorderedSky = [...optimalXi];
  const [sky] = reorderedSky.splice(skyIdx, 1);
  reorderedSky.unshift(sky);
  const skyRating = ratePlayingXI(reorderedSky, impact);
  assert.equal(
    skyRating.weaknesses.some((w) => /non-opener/i.test(w)),
    false,
    'Expected no non-opener weakness penalty'
  );
  assert.equal(skyRating.overallScore, optimalRating.overallScore);
  assert.deepEqual(skyRating.criteriaScores, optimalRating.criteriaScores);

  // Explicitly test Sunil Narine (listed as Opener) at #1 vs #8 lower order
  const kkrRoster = [...retained.KKR];
  const narine = kkrRoster.find((p) => p.name === 'Sunil Narine');
  assert.ok(narine, 'Expected Sunil Narine in KKR retained squad');
  const narineOpeningXi = [narine, ...kkrRoster.filter((p) => p.id !== narine.id)].slice(0, 11);
  const narineLowerOrderXi = [...narineOpeningXi.slice(1), narine];
  const narineOpenRating = ratePlayingXI(narineOpeningXi, null, null, kkrRoster);
  const narineLowerRating = ratePlayingXI(narineLowerOrderXi, null, null, kkrRoster);
  assert.equal(
    narineLowerRating.overallScore,
    narineOpenRating.overallScore,
    'Expected Sunil Narine opening vs lower order to produce identical rating'
  );
  assert.deepEqual(narineLowerRating.criteriaScores, narineOpenRating.criteriaScores);
});

test('suggestBestPlayingXI picks distinct Batting-2nd and Bowling-2nd Impact Subs respecting overseas cap', () => {
  const retained = buildRetainedPlayersMap();
  const mini = buildMiniAuctionPool();
  const domesticBatters = mini.filter((p) => !p.isOverseas && (p.role === 'BAT' || p.role === 'WK')).slice(0, 3);
  const domesticBowlers = mini.filter((p) => !p.isOverseas && p.role === 'BOWL').slice(0, 3);
  const overseasStars = mini.filter((p) => p.isOverseas).slice(0, 4);
  const roster = [...retained.MI, ...domesticBatters, ...domesticBowlers, ...overseasStars];

  const { xiIds, impactBatSecondId, impactBowlSecondId } = suggestBestPlayingXI(roster, 4);
  assert.equal(xiIds.length, 11);
  assert.ok(impactBatSecondId !== null, 'Expected Batting-2nd Impact Sub');
  assert.ok(impactBowlSecondId !== null, 'Expected Bowling-2nd Impact Sub');
  assert.notEqual(impactBatSecondId, impactBowlSecondId, 'Both Impact Sub slots must be distinct players');
  assert.equal(xiIds.includes(impactBatSecondId!), false);
  assert.equal(xiIds.includes(impactBowlSecondId!), false);

  const byId = new Map(roster.map((p) => [p.id, p]));
  const xiPlayers = xiIds.map((id) => byId.get(id)!);
  const batSub = byId.get(impactBatSecondId!)!;
  const bowlSub = byId.get(impactBowlSecondId!)!;

  assert.ok(
    batSub.role === 'BAT' || batSub.role === 'WK' || batSub.role === 'AR',
    `Expected batting-capable Batting-2nd sub, got ${batSub.name} (${batSub.role})`
  );
  assert.ok(
    bowlSub.role === 'BOWL' || bowlSub.role === 'AR',
    `Expected bowling-capable Bowling-2nd sub, got ${bowlSub.name} (${bowlSub.role})`
  );

  const overseasInXi = xiPlayers.filter((p) => p.isOverseas).length;
  if (overseasInXi >= 4) {
    assert.equal(batSub.isOverseas, false, 'Batting-2nd Impact Sub must be domestic when 4 OS in XI');
    assert.equal(bowlSub.isOverseas, false, 'Bowling-2nd Impact Sub must be domestic when 4 OS in XI');
  }

  const dualRating = ratePlayingXI(xiPlayers, batSub, bowlSub);
  assert.ok(dualRating.overallScore >= 6.5 && dualRating.overallScore <= 10);
  assert.ok(dualRating.strengths.some((s) => /chasing impact edge/i.test(s)));
  assert.ok(dualRating.strengths.some((s) => /defending impact edge/i.test(s)));

  const missingSubsRating = ratePlayingXI(xiPlayers, null, null);
  assert.ok(missingSubsRating.weaknesses.some((w) => /batting 2nd/i.test(w)));
  assert.ok(missingSubsRating.weaknesses.some((w) => /bowling 2nd/i.test(w)));
  assert.ok(
    missingSubsRating.overallScore <= dualRating.overallScore,
    'Expected empty Impact slots to score <= filled dual Impact slots'
  );
});

test('EVALUATION_CRITERIA weights sum to 100% and match overallScore calculation across all 9 criteria', () => {
  const totalWeight = EVALUATION_CRITERIA.reduce((sum, c) => sum + c.weight, 0);
  assert.ok(Math.abs(totalWeight - 1.0) < 1e-6, `Expected weights to sum to 1.0, got ${totalWeight}`);
  assert.equal(EVALUATION_CRITERIA.length, 9);

  const retained = buildRetainedPlayersMap();
  const mini = buildMiniAuctionPool();
  const fullRoster = [
    ...retained.MI,
    ...mini.filter((p) => !p.isOverseas).slice(0, 6),
    ...mini.filter((p) => p.isOverseas).slice(0, 3),
  ];

  const { xiIds, impactBatSecondId, impactBowlSecondId } = suggestBestPlayingXI(fullRoster, 4);
  const byId = new Map(fullRoster.map((p) => [p.id, p]));
  const xiPlayers = xiIds.map((id) => byId.get(id)!);
  const batSub = impactBatSecondId ? byId.get(impactBatSecondId) ?? null : null;
  const bowlSub = impactBowlSecondId ? byId.get(impactBowlSecondId) ?? null : null;

  const report = ratePlayingXI(xiPlayers, batSub, bowlSub, fullRoster);
  for (const c of EVALUATION_CRITERIA) {
    const val = report.criteriaScores[c.key];
    assert.ok(val >= 1 && val <= 10, `Expected ${c.key} in [1, 10], got ${val}`);
  }

  const expectedOverall =
    Math.round(
      Math.min(
        10,
        Math.max(
          1,
          EVALUATION_CRITERIA.reduce((sum, c) => sum + report.criteriaScores[c.key] * c.weight, 0)
        )
      ) * 10
    ) / 10;
  assert.equal(report.overallScore, expectedOverall);

  // Stronger fullRoster bench increases benchStrength
  const noExtraBenchReport = ratePlayingXI(xiPlayers, batSub, bowlSub, [
    ...xiPlayers,
    ...(batSub ? [batSub] : []),
    ...(bowlSub ? [bowlSub] : []),
  ]);
  assert.ok(
    report.criteriaScores.benchStrength > noExtraBenchReport.criteriaScores.benchStrength,
    `Expected deep bench (${report.criteriaScores.benchStrength}) > empty bench (${noExtraBenchReport.criteriaScores.benchStrength})`
  );

  // MI core with Rohit/Hardik/Bumrah/SKY should score strongly on captaincy & big-match ability
  assert.ok(
    report.criteriaScores.captaincy >= 8.0,
    `Expected high captaincy score for MI core, got ${report.criteriaScores.captaincy}`
  );
  assert.ok(
    report.criteriaScores.bigMatchAbility >= 7.5,
    `Expected high big-match ability for MI core, got ${report.criteriaScores.bigMatchAbility}`
  );
});


