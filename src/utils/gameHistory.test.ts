import assert from 'node:assert/strict';
import test from 'node:test';
import { FRANCHISE_IDS } from '../shared/franchises';
import type { SavedAuctionSession } from '../shared/types';
import {
  filterAndSortGameHistory,
  formatRelativeDate,
  getGameHistoryStats,
  isValidSavedSession,
  reconstructGameData,
  upsertSavedSessionList,
} from './gameHistory';

function makeSession(overrides: Partial<SavedAuctionSession> = {}): SavedAuctionSession {
  const franchises = {} as SavedAuctionSession['franchises'];
  for (const fid of FRANCHISE_IDS) {
    franchises[fid] = {
      franchiseId: fid,
      isCpu: fid !== 'MI',
      ownerLabel: fid === 'MI' ? 'Aryan' : `${fid} CPU Rival`,
      initialPurseCr: 130,
      purseRemainingCr: 50,
      boughtPlayers: [],
      maxSquad: 25,
      maxOverseas: 8,
      rtmCardsRemaining: 0,
    };
  }
  return {
    version: 1,
    savedAt: 1_700_000_000_000,
    sourceRoomCode: 'ROOM01',
    roomName: "Aryan's Mini 2027 Room",
    mode: 'mini_2027',
    visibility: 'public',
    totalPurseCr: 130,
    maxSquad: 25,
    maxOverseas: 8,
    rtmCardsPerTeam: 0,
    bidTimerSeconds: 12,
    savedFromPhase: 'PAUSED',
    currentPlayerIndex: 5,
    currentBidCr: null,
    highestBidderFranchiseId: null,
    isAcceleratedRound: false,
    acceleratedQueue: [],
    soldIds: ['p1', 'p2'],
    unsoldIds: ['p3'],
    franchises,
    feed: [],
    myFranchiseId: 'MI',
    myOwnerName: 'Aryan',
    sourceType: 'auto',
    ...overrides,
  };
}

test('isValidSavedSession validates required schema fields cleanly', () => {
  assert.equal(isValidSavedSession(makeSession()), true);
  assert.equal(isValidSavedSession(null), false);
  assert.equal(isValidSavedSession({ version: 2, mode: 'mini_2027' }), false);
  assert.equal(isValidSavedSession({ ...makeSession(), sourceRoomCode: '' }), false);
});

test('upsertSavedSessionList deduplicates by roomCode, sorts newest first, and preserves manual flag', () => {
  const manual = makeSession({
    sourceRoomCode: 'ALPHA1',
    savedAt: 1000,
    sourceType: 'manual',
    soldIds: ['p1'],
  });
  const other = makeSession({
    sourceRoomCode: 'BETA22',
    savedAt: 2000,
    savedFromPhase: 'COMPLETED',
  });
  const autoUpdate = makeSession({
    sourceRoomCode: 'ALPHA1',
    savedAt: 3000,
    sourceType: 'auto',
    soldIds: ['p1', 'p2', 'p3'],
  });

  const merged = upsertSavedSessionList([manual, other], autoUpdate);
  assert.equal(merged.length, 2);
  assert.equal(merged[0].sourceRoomCode, 'ALPHA1');
  assert.equal(merged[0].sourceType, 'manual');
  assert.equal(merged[0].soldIds.length, 3);
  assert.equal(merged[1].sourceRoomCode, 'BETA22');
});

test('filterAndSortGameHistory filters by search query, mode, and status', () => {
  const s1 = makeSession({
    sourceRoomCode: 'MINI01',
    roomName: 'Friday Mini Auction',
    mode: 'mini_2027',
    savedFromPhase: 'PAUSED',
    savedAt: 100,
  });
  const s2 = makeSession({
    sourceRoomCode: 'MEGA99',
    roomName: 'Championship Mega Night',
    mode: 'mega',
    savedFromPhase: 'COMPLETED',
    savedAt: 300,
    myFranchiseId: 'CSK',
  });
  const s3 = makeSession({
    sourceRoomCode: 'LGND77',
    roomName: 'Legends Throwback',
    mode: 'mega_legends',
    savedFromPhase: 'LOBBY',
    savedAt: 200,
  });

  const all = [s1, s2, s3];
  assert.deepEqual(
    filterAndSortGameHistory(all).map((s) => s.sourceRoomCode),
    ['MEGA99', 'LGND77', 'MINI01']
  );
  assert.deepEqual(
    filterAndSortGameHistory(all, { mode: 'mega' }).map((s) => s.sourceRoomCode),
    ['MEGA99']
  );
  assert.deepEqual(
    filterAndSortGameHistory(all, { status: 'COMPLETED' }).map((s) => s.sourceRoomCode),
    ['MEGA99']
  );
  assert.deepEqual(
    filterAndSortGameHistory(all, { status: 'IN_PROGRESS' }).map((s) => s.sourceRoomCode),
    ['MINI01']
  );
  assert.deepEqual(
    filterAndSortGameHistory(all, { query: 'throwback' }).map((s) => s.sourceRoomCode),
    ['LGND77']
  );
  assert.deepEqual(
    filterAndSortGameHistory(all, { query: 'csk' }).map((s) => s.sourceRoomCode),
    ['MEGA99']
  );

  const stats = getGameHistoryStats(all);
  assert.deepEqual(stats, {
    totalGames: 3,
    completedGames: 1,
    inProgressGames: 1,
    totalPlayersSold: 6,
  });
});

test('reconstructGameData rebuilds retained squads for mini_2027 and sorts top buys', () => {
  const session = makeSession({ mode: 'mini_2027' });
  const poolSample = reconstructGameData(session).pool.slice(0, 2);
  session.franchises.MI.boughtPlayers = [
    { playerId: poolSample[0].id, franchiseId: 'MI', priceCr: 6.5, soldAt: 1 },
  ];
  session.franchises.CSK.boughtPlayers = [
    { playerId: poolSample[1].id, franchiseId: 'CSK', priceCr: 12.25, soldAt: 2 },
  ];

  const data = reconstructGameData(session);
  assert.ok(data.franchises.MI.retainedPlayers.length > 0);
  assert.equal(data.topBuys.length, 2);
  assert.equal(data.topBuys[0].priceCr, 12.25);
  assert.equal(data.topBuys[0].franchiseId, 'CSK');
  assert.equal(data.topBuys[1].priceCr, 6.5);
});

test('formatRelativeDate returns crisp readable labels', () => {
  const now = 1_700_000_000_000;
  assert.equal(formatRelativeDate(now - 10_000, now), 'Just now');
  assert.equal(formatRelativeDate(now - 5 * 60_000, now), '5m ago');
  assert.equal(formatRelativeDate(now - 3 * 3_600_000, now), '3h ago');
  assert.equal(formatRelativeDate(now - 26 * 3_600_000, now), 'Yesterday');
  assert.equal(formatRelativeDate(now - 4 * 86_400_000, now), '4d ago');
});
