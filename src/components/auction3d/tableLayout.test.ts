import test from 'node:test';
import assert from 'node:assert/strict';
import { FRANCHISES } from '../../shared/franchises';
import type { FranchiseId, FranchiseState, RoomSnapshot } from '../../shared/types';
import {
  computeTableSlotsForCount,
  getActiveFranchiseIds,
  getBroadcastCameraForCount,
} from './tableLayout';

function makeRoom(overrides: Partial<RoomSnapshot> & { seated?: FranchiseId[]; cpus?: FranchiseId[] }): RoomSnapshot {
  const franchises = {} as Record<FranchiseId, FranchiseState>;
  const seated = new Set(overrides.seated ?? []);
  const cpus = new Set(overrides.cpus ?? []);

  for (const f of FRANCHISES) {
    franchises[f.id] = {
      franchiseId: f.id,
      ownerClientId: seated.has(f.id) ? `client-${f.id}` : null,
      ownerName: seated.has(f.id) ? `Owner ${f.id}` : cpus.has(f.id) ? `${f.id} CPU` : null,
      isCpu: cpus.has(f.id),
      initialPurseCr: 120,
      purseRemainingCr: 120,
      retainedPlayers: [],
      boughtPlayers: [],
      maxSquad: 25,
      maxOverseas: 8,
      rtmCardsRemaining: 2,
    };
  }

  return {
    roomCode: 'TEST01',
    roomName: 'Test Room',
    mode: 'mega',
    visibility: 'private',
    phase: 'LIVE',
    hostClientId: 'client-MI',
    totalPurseCr: 120,
    maxSquad: 25,
    maxOverseas: 8,
    rtmCardsPerTeam: 2,
    bidTimerSeconds: 12,
    timerRemainingMs: 12000,
    timerEndsAtMs: null,
    serverNowMs: Date.now(),
    totalSets: 42,
    totalPoolCount: 465,
    currentPlayerIndex: 0,
    currentPlayer: null,
    currentBidCr: null,
    highestBidderFranchiseId: null,
    passedFranchiseIds: [],
    rtmState: null,
    lastHammerResult: null,
    isAcceleratedRound: false,
    acceleratedQueue: [],
    franchises,
    participants: [],
    trades: [],
    feed: [],
    soldIds: [],
    unsoldIds: [],
    confirmedLineups: {},
    ...overrides,
  } as RoomSnapshot;
}

test('getActiveFranchiseIds shows only joined human teams (and grows dynamically when another joins)', () => {
  const twoTeamRoom = makeRoom({ seated: ['MI', 'CSK'] });
  assert.deepEqual(getActiveFranchiseIds(twoTeamRoom), ['MI', 'CSK']);

  // Suddenly RCB joins mid-game
  const threeTeamRoom = makeRoom({ seated: ['MI', 'CSK', 'RCB'] });
  assert.deepEqual(getActiveFranchiseIds(threeTeamRoom), ['MI', 'CSK', 'RCB']);

  // All 10 seated when CPU bots fill empty teams
  const withCpus = makeRoom({
    seated: ['MI', 'CSK'],
    cpus: ['RCB', 'KKR', 'DC', 'PBKS', 'RR', 'SRH', 'GT', 'LSG'],
  });
  assert.equal(getActiveFranchiseIds(withCpus).length, 10);
});

test('computeTableSlotsForCount returns exact symmetrical non-overlapping slots for every team count 1..10', () => {
  for (let count = 1; count <= 10; count++) {
    const slots = computeTableSlotsForCount(count);
    assert.equal(slots.length, count, `Expected ${count} slots for count=${count}`);

    // Minimum center-to-center distance between any two tables must keep 3.35m desks clear of overlap
    for (let i = 0; i < slots.length; i++) {
      for (let j = i + 1; j < slots.length; j++) {
        const dx = slots[i].x - slots[j].x;
        const dz = slots[i].z - slots[j].z;
        const dist = Math.hypot(dx, dz);
        assert.ok(
          dist >= 3.8,
          `Overlap risk at count=${count}: slot ${i} & ${j} are only ${dist.toFixed(2)}m apart`
        );
      }
    }

    // X coordinates must be symmetric around 0
    const sumX = slots.reduce((s, slot) => s + slot.x, 0);
    assert.ok(Math.abs(sumX) < 1e-6, `Expected symmetric layout around x=0 for count=${count}, got sum=${sumX}`);
  }
});

test('getBroadcastCameraForCount zooms closer for 2-team duels than full 10-team halls', () => {
  const twoCam = getBroadcastCameraForCount(2);
  const tenCam = getBroadcastCameraForCount(10);
  assert.ok(twoCam.pos[2] < tenCam.pos[2], 'Expected closer camera z for 2-team duel');
  assert.ok(twoCam.pos[1] < tenCam.pos[1], 'Expected lower camera height for 2-team duel');
});
