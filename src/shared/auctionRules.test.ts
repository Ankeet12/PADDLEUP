import test from 'node:test';
import assert from 'node:assert/strict';
import {
  canFranchiseBid,
  clampCustomRules,
  formatCr,
  getNextBidIncrement,
  getRequiredBidAmount,
  MODE_CONFIG,
  roundCr,
} from './auctionRules';
import { FRANCHISE_IDS } from './franchises';
import {
  buildMegaAuctionPool,
  buildMegaLegendsPool,
  buildMiniAuctionPool,
  buildRetainedPlayersMap,
} from './playerPool';
import type { AuctionPlayer, FranchiseState } from './types';

test('IPL auction increment ladder follows official tiers', () => {
  assert.equal(getNextBidIncrement(0.3), 0.05);
  assert.equal(getNextBidIncrement(0.95), 0.05);
  assert.equal(getNextBidIncrement(1.0), 0.1);
  assert.equal(getNextBidIncrement(1.9), 0.1);
  assert.equal(getNextBidIncrement(2.0), 0.2);
  assert.equal(getNextBidIncrement(4.8), 0.2);
  assert.equal(getNextBidIncrement(5.0), 0.25);
  assert.equal(getNextBidIncrement(18.5), 0.25);
});

test('Required bid amount opens at base price and advances cleanly without float drift', () => {
  assert.equal(getRequiredBidAmount(null, 0.3), 0.3);
  assert.equal(getRequiredBidAmount(0.3, 0.3), 0.35);
  assert.equal(getRequiredBidAmount(0.95, 0.3), 1.0);
  assert.equal(getRequiredBidAmount(1.9, 1.5), 2.0);
  assert.equal(getRequiredBidAmount(4.8, 2.0), 5.0);
  assert.equal(roundCr(1.1 + 0.1), 1.2);
});

test('Currency formatter renders lakhs below 1 Cr and crores above', () => {
  assert.equal(formatCr(0.3), '₹30 L');
  assert.equal(formatCr(0.75), '₹75 L');
  assert.equal(formatCr(1.0), '₹1.00 Cr');
  assert.equal(formatCr(16.35), '₹16.35 Cr');
});

test('Mini Auction 2027 pool has exactly 282 players across 39 sets and unique names', () => {
  const miniPool = buildMiniAuctionPool();
  assert.equal(miniPool.length, MODE_CONFIG.mini_2027.expectedPoolCount);
  assert.equal(miniPool.length, 282);

  const setNumbers = new Set(miniPool.map((p) => p.setNumber));
  assert.equal(setNumbers.size, 39);
  for (let s = 1; s <= 39; s++) {
    assert.equal(setNumbers.has(s), true, `Missing set ${s}`);
  }

  const names = new Set(miniPool.map((p) => p.name.toLowerCase()));
  assert.equal(names.size, miniPool.length);
});

test('Mega Auction pool has 465 players (> 460) and zero retained markers', () => {
  const megaPool = buildMegaAuctionPool();
  assert.equal(megaPool.length, 465);
  assert.ok(megaPool.length > 460);
  assert.equal(
    megaPool.every((p) => p.retainedBy === undefined),
    true
  );
  const names = new Set(megaPool.map((p) => p.name.toLowerCase()));
  assert.equal(names.size, megaPool.length);
});

test('Legends + Mega Auction pool has 525 unique players across 45 sets with 60 IPL legends in Sets 1-3', () => {
  const legendsMegaPool = buildMegaLegendsPool();
  assert.equal(legendsMegaPool.length, MODE_CONFIG.mega_legends.expectedPoolCount);
  assert.equal(legendsMegaPool.length, 525);
  assert.equal(
    legendsMegaPool.every((p) => p.retainedBy === undefined),
    true
  );

  const setNumbers = new Set(legendsMegaPool.map((p) => p.setNumber));
  assert.equal(setNumbers.size, 45);
  for (let s = 1; s <= 45; s++) {
    assert.equal(setNumbers.has(s), true, `Missing set ${s}`);
  }

  const names = new Set(legendsMegaPool.map((p) => p.name.toLowerCase()));
  assert.equal(names.size, legendsMegaPool.length);

  const earlyLegendNames = new Set(
    legendsMegaPool.filter((p) => p.setNumber <= 3).map((p) => p.name)
  );
  assert.equal(earlyLegendNames.size, 60);
  for (const icon of [
    'Sachin Tendulkar',
    'MS Dhoni',
    'AB de Villiers',
    'Lasith Malinga',
    'Shane Warne',
    'Sourav Ganguly',
    'Michael Hussey',
    'Pragyan Ojha',
  ]) {
    assert.equal(earlyLegendNames.has(icon), true, `Missing IPL Legend ${icon}`);
  }
});

test('All 10 franchises have valid retained squads leaving positive Mini Auction purse out of ₹130 Cr', () => {
  const retained = buildRetainedPlayersMap();
  assert.equal(FRANCHISE_IDS.length, 10);
  for (const fid of FRANCHISE_IDS) {
    const players = retained[fid];
    assert.ok(players.length >= 6);
    const spent = players.reduce((sum, p) => sum + (p.retainedPriceCr ?? 0), 0);
    const remaining = roundCr(MODE_CONFIG.mini_2027.totalPurseCr - spent);
    assert.ok(remaining >= 20, `${fid} has too little remaining purse: ${remaining}`);
  }
});

test('Franchise bid validation enforces purse, squad size 25, overseas cap 8, and highest-bidder lock', () => {
  const overseasPlayer: AuctionPlayer = {
    id: 'ov_1',
    name: 'Test Overseas',
    country: 'Australia',
    isOverseas: true,
    role: 'BAT',
    battingStyle: 'RHB',
    bowlingStyle: 'Right-arm offbreak',
    age: 27,
    iplCaps: 20,
    basePriceCr: 2.0,
    setNumber: 1,
    setName: 'Marquee',
    statsSummary: '1000 runs',
  };
  const map = new Map<string, AuctionPlayer>([['ov_1', overseasPlayer]]);

  const franchise: FranchiseState = {
    franchiseId: 'MI',
    ownerClientId: 'c1',
    ownerName: 'Owner',
    isCpu: false,
    initialPurseCr: 120,
    purseRemainingCr: 10,
    retainedPlayers: Array.from({ length: 8 }, (_, i) => ({
      ...overseasPlayer,
      id: `ret_ov_${i}`,
    })),
    boughtPlayers: [],
    maxSquad: 25,
    maxOverseas: 8,
    rtmCardsRemaining: 2,
  };

  const ovCheck = canFranchiseBid(franchise, overseasPlayer, 2.0, null, map);
  assert.equal(ovCheck.allowed, false);
  assert.match(ovCheck.reason ?? '', /Overseas limit/);

  const domesticPlayer: AuctionPlayer = {
    ...overseasPlayer,
    id: 'dom_1',
    country: 'India',
    isOverseas: false,
  };
  assert.equal(canFranchiseBid(franchise, domesticPlayer, 2.0, null, map).allowed, true);
  assert.equal(canFranchiseBid(franchise, domesticPlayer, 2.0, 'MI', map).allowed, false);
  assert.equal(canFranchiseBid(franchise, domesticPlayer, 11.0, null, map).allowed, false);
});

test('clampCustomRules respects bounds, mode defaults, RTM cards, and overseas <= squad cap', () => {
  const miniDefaults = clampCustomRules('mini_2027');
  assert.deepEqual(miniDefaults, {
    totalPurseCr: 130,
    maxSquad: 25,
    maxOverseas: 8,
    bidTimerSeconds: 12,
    rtmCardsPerTeam: 0,
  });

  const megaDefaults = clampCustomRules('mega');
  assert.deepEqual(megaDefaults, {
    totalPurseCr: 120,
    maxSquad: 25,
    maxOverseas: 8,
    bidTimerSeconds: 12,
    rtmCardsPerTeam: 2,
  });

  const legendsDefaults = clampCustomRules('mega_legends');
  assert.deepEqual(legendsDefaults, {
    totalPurseCr: 140,
    maxSquad: 25,
    maxOverseas: 8,
    bidTimerSeconds: 12,
    rtmCardsPerTeam: 2,
  });

  const clamped = clampCustomRules('mega', {
    totalPurseCr: 999,
    maxSquad: 12,
    maxOverseas: 15,
    bidTimerSeconds: 2,
    rtmCardsPerTeam: 99,
  });
  assert.deepEqual(clamped, {
    totalPurseCr: 300,
    maxSquad: 12,
    maxOverseas: 12,
    bidTimerSeconds: 6,
    rtmCardsPerTeam: 6,
  });
});
