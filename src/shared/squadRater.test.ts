import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildMegaAuctionPool,
  buildMegaLegendsPool,
  buildMiniAuctionPool,
  buildRetainedPlayersMap,
} from './playerPool';
import {
  EVALUATION_CRITERIA,
  getCompatibleBattingSlotRange,
  ratePlayingXI,
  suggestBestPlayingXI,
} from './squadRater';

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

test('ratePlayingXI allows versatile players across compatible slots while penalizing rigid out-of-position placements', () => {
  const retained = buildRetainedPlayersMap();
  const mega = buildMegaAuctionPool();
  const mini = buildMiniAuctionPool();
  const legends = buildMegaLegendsPool();
  const allPlayers = [...Object.values(retained).flat(), ...mega, ...mini, ...legends];
  const findPlayer = (name: string) => {
    const p = allPlayers.find((item) => item.name === name);
    assert.ok(p, `Expected player ${name} in pools`);
    return p;
  };

  const narine = findPlayer('Sunil Narine');
  const buttler = findPlayer('Jos Buttler');
  const sehwag = findPlayer('Virender Sehwag');
  const sky = findPlayer('Suryakumar Yadav');
  const miller = findPlayer('David Miller');

  assert.deepEqual(getCompatibleBattingSlotRange(narine), [1, 9]);
  assert.deepEqual(getCompatibleBattingSlotRange(buttler), [1, 6]);
  assert.deepEqual(getCompatibleBattingSlotRange(sehwag), [1, 2]);
  assert.deepEqual(getCompatibleBattingSlotRange(sky), [3, 5]);
  assert.deepEqual(getCompatibleBattingSlotRange(miller), [4, 7]);

  // Companion 10 players whose compatible ranges stay valid whether the test subject is at #1, #5, or #8
  const companions = [
    findPlayer('KL Rahul'), // [1, 5] -> #1 or #2
    findPlayer('Rohit Sharma'), // [1, 5] -> #2 or #3
    findPlayer('AB de Villiers'), // [1, 6] -> #3 or #4
    findPlayer('Glenn Maxwell'), // [3, 7] -> #4 or #5
    findPlayer('Riyan Parag'), // [3, 7] -> #5 or #6
    findPlayer('Ravindra Jadeja'), // [4, 8] -> #6 or #7
    findPlayer('Axar Patel'), // [4, 8] -> #7 or #8
    findPlayer('Rashid Khan'), // [6, 10] -> stays #9
    findPlayer('Pat Cummins'), // [7, 11] -> stays #10
    findPlayer('Jasprit Bumrah'), // [9, 11] -> stays #11
  ];

  const placeAtSlot = (subject: typeof narine, slot: number) => {
    const xi = [...companions];
    xi.splice(slot - 1, 0, subject);
    return xi;
  };

  // Sunil Narine at #1 vs #8 -> identical score and zero out-of-position weakness
  const narineAt1 = ratePlayingXI(placeAtSlot(narine, 1), null);
  const narineAt8 = ratePlayingXI(placeAtSlot(narine, 8), null);
  assert.equal(
    narineAt1.weaknesses.some((w) => /out-of-position/i.test(w)),
    false,
    `Unexpected OOP weakness for Narine at #1: ${narineAt1.weaknesses.join('; ')}`
  );
  assert.equal(
    narineAt8.weaknesses.some((w) => /out-of-position/i.test(w)),
    false,
    `Unexpected OOP weakness for Narine at #8: ${narineAt8.weaknesses.join('; ')}`
  );
  assert.equal(narineAt8.overallScore, narineAt1.overallScore);
  assert.deepEqual(narineAt8.criteriaScores, narineAt1.criteriaScores);

  // Jos Buttler at #1 vs #5 -> identical score and zero out-of-position weakness
  const buttlerAt1 = ratePlayingXI(placeAtSlot(buttler, 1), null);
  const buttlerAt5 = ratePlayingXI(placeAtSlot(buttler, 5), null);
  assert.equal(
    buttlerAt1.weaknesses.some((w) => /out-of-position/i.test(w)),
    false,
    `Unexpected OOP weakness for Buttler at #1: ${buttlerAt1.weaknesses.join('; ')}`
  );
  assert.equal(
    buttlerAt5.weaknesses.some((w) => /out-of-position/i.test(w)),
    false,
    `Unexpected OOP weakness for Buttler at #5: ${buttlerAt5.weaknesses.join('; ')}`
  );
  assert.equal(buttlerAt5.overallScore, buttlerAt1.overallScore);
  assert.deepEqual(buttlerAt5.criteriaScores, buttlerAt1.criteriaScores);

  // Virender Sehwag at #8 (6-down) vs #1 -> penalized with clear weakness
  const sehwagAt1 = ratePlayingXI(placeAtSlot(sehwag, 1), null);
  const sehwagAt8 = ratePlayingXI(placeAtSlot(sehwag, 8), null);
  assert.ok(
    sehwagAt8.overallScore < sehwagAt1.overallScore,
    `Expected Sehwag at #8 (${sehwagAt8.overallScore}) < #1 (${sehwagAt1.overallScore})`
  );
  assert.ok(
    sehwagAt8.criteriaScores.battingStrength < sehwagAt1.criteriaScores.battingStrength,
    'Expected battingStrength drop for Sehwag at #8'
  );
  assert.ok(
    sehwagAt8.criteriaScores.squadBalance < sehwagAt1.criteriaScores.squadBalance,
    'Expected squadBalance drop for Sehwag at #8'
  );
  assert.ok(
    sehwagAt8.weaknesses.some((w) => /Out-of-position batting order:.*Virender Sehwag at #8 \(best #1–#2\)/.test(w)),
    `Expected explicit OOP weakness for Sehwag at #8, got: ${sehwagAt8.weaknesses.join('; ')}`
  );

  // Suryakumar Yadav at #1 vs #4 -> penalized
  const skyAt4 = ratePlayingXI(placeAtSlot(sky, 4), null);
  const skyAt1 = ratePlayingXI(placeAtSlot(sky, 1), null);
  assert.ok(skyAt1.overallScore < skyAt4.overallScore);
  assert.ok(
    skyAt1.weaknesses.some((w) => /Out-of-position batting order:.*Suryakumar Yadav at #1 \(best #3–#5\)/.test(w)),
    `Expected explicit OOP weakness for SKY at #1, got: ${skyAt1.weaknesses.join('; ')}`
  );

  // David Miller at #1 vs #5 -> penalized
  const millerAt5 = ratePlayingXI(placeAtSlot(miller, 5), null);
  const millerAt1 = ratePlayingXI(placeAtSlot(miller, 1), null);
  assert.ok(millerAt1.overallScore < millerAt5.overallScore);
  assert.ok(
    millerAt1.weaknesses.some((w) => /Out-of-position batting order:.*David Miller at #1 \(best #4–#7\)/.test(w)),
    `Expected explicit OOP weakness for Miller at #1, got: ${millerAt1.weaknesses.join('; ')}`
  );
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


