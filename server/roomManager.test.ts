import test from 'node:test';
import assert from 'node:assert/strict';
import { getPoolForMode } from '../src/shared/playerPool';
import { RoomManager } from './roomManager';

test('Room creation, multiplayer join, bidding timer reset, and hammer settlement flow', () => {
  const manager = new RoomManager({ seedPublicRooms: false });

  const { clientId: hostId, snapshot: created } = manager.createRoom({
    hostName: 'Aryan',
    mode: 'mini_2027',
    visibility: 'private',
    franchiseId: 'MI',
    bidTimerSeconds: 10,
  });

  assert.equal(created.phase, 'LOBBY');
  assert.equal(created.franchises.MI.ownerName, 'Aryan');
  assert.equal(created.totalPoolCount, 282);
  assert.equal(created.totalSets, 39);

  // Disable default CPU bots for deterministic 2-human timer settlement test
  manager.setCpuAutoFill(created.roomCode, hostId, false);

  // Second owner joins as CSK
  const { clientId: rivalId, snapshot: joined } = manager.joinRoom({
    roomCode: created.roomCode,
    name: 'Vikram',
    franchiseId: 'CSK',
  });
  assert.equal(joined.franchises.CSK.ownerName, 'Vikram');

  // Spectator joins
  const { clientId: specId, snapshot: specJoined } = manager.joinRoom({
    roomCode: created.roomCode,
    name: 'Riya',
    franchiseId: null,
    asSpectator: true,
  });
  assert.equal(
    specJoined.participants.find((p) => p.clientId === specId)?.isSpectator,
    true
  );

  // Host starts auction at t=1000
  const started = manager.startAuction(created.roomCode, hostId, 1000);
  assert.equal(started.phase, 'LIVE');
  assert.equal(started.timerEndsAtMs, 11000);
  const firstPlayer = started.currentPlayer!;
  assert.ok(firstPlayer);

  // Host (MI) bids at t=5000 -> opens at basePriceCr and resets timer to 5000 + 10000 = 15000
  const bid1 = manager.placeBid(created.roomCode, hostId, undefined, 5000);
  assert.equal(bid1.currentBidCr, firstPlayer.basePriceCr);
  assert.equal(bid1.highestBidderFranchiseId, 'MI');
  assert.equal(bid1.timerEndsAtMs, 15000);

  // Rival (CSK) counter-bids at t=12000 -> increments and resets timer to 22000
  const bid2 = manager.placeBid(created.roomCode, rivalId, undefined, 12000);
  assert.ok((bid2.currentBidCr ?? 0) > firstPlayer.basePriceCr);
  assert.equal(bid2.highestBidderFranchiseId, 'CSK');
  assert.equal(bid2.timerEndsAtMs, 22000);

  // Spectator cannot bid
  assert.throws(() => manager.placeBid(created.roomCode, specId, undefined, 13000), /Spectators cannot/);

  // Timer expires at t=22001 -> HAMMER_RESULT SOLD to CSK
  manager.tick(22001);
  const afterHammer = manager.getSnapshot(created.roomCode)!;
  assert.equal(afterHammer.phase, 'HAMMER_RESULT');
  assert.equal(afterHammer.lastHammerResult?.status, 'SOLD');
  assert.equal(afterHammer.lastHammerResult?.franchiseId, 'CSK');
  assert.equal(afterHammer.franchises.CSK.boughtPlayers.length, 1);

  // 4.8s later -> advances to player #2 after closing call finishes
  manager.tick(27000);
  const nextRound = manager.getSnapshot(created.roomCode)!;
  assert.equal(nextRound.phase, 'LIVE');
  assert.equal(nextRound.currentPlayerIndex, 1);
  assert.equal(nextRound.currentBidCr, null);
});

test('Mega Auction initializes all 10 franchises from scratch with ₹120 Cr purse and 465 players', () => {
  const manager = new RoomManager({ seedPublicRooms: false });
  const { snapshot } = manager.createRoom({
    hostName: 'Host',
    mode: 'mega',
    visibility: 'public',
    franchiseId: 'RCB',
  });

  assert.equal(snapshot.totalPoolCount, 465);
  assert.equal(snapshot.franchises.RCB.initialPurseCr, 120);
  assert.equal(snapshot.franchises.RCB.purseRemainingCr, 120);
  assert.equal(snapshot.franchises.RCB.retainedPlayers.length, 0);
  assert.equal(manager.getPublicRooms().length, 1);
});

test('Host can customize purse, max squad, and foreign slots at creation and in Lobby, enforced during bidding', () => {
  const manager = new RoomManager({ seedPublicRooms: false });
  const { clientId: hostId, snapshot: created } = manager.createRoom({
    hostName: 'CustomHost',
    mode: 'mega',
    visibility: 'private',
    franchiseId: 'MI',
    totalPurseCr: 180,
    maxSquad: 18,
    maxOverseas: 5,
    bidTimerSeconds: 15,
  });

  assert.equal(created.totalPurseCr, 180);
  assert.equal(created.maxSquad, 18);
  assert.equal(created.maxOverseas, 5);
  assert.equal(created.franchises.MI.initialPurseCr, 180);
  assert.equal(created.franchises.MI.purseRemainingCr, 180);
  assert.equal(created.franchises.MI.maxSquad, 18);
  assert.equal(created.franchises.MI.maxOverseas, 5);

  const updated = manager.updateRoomRules(created.roomCode, hostId, {
    totalPurseCr: 200,
    maxSquad: 15,
    maxOverseas: 1,
  });

  assert.equal(updated.totalPurseCr, 200);
  assert.equal(updated.maxSquad, 15);
  assert.equal(updated.maxOverseas, 1);
  assert.equal(updated.franchises.CSK.purseRemainingCr, 200);
  assert.equal(updated.franchises.MI.maxOverseas, 1);

  const started = manager.startAuction(created.roomCode, hostId, 1000);
  assert.throws(
    () => manager.updateRoomRules(created.roomCode, hostId, { maxSquad: 20 }),
    /lobby/i
  );

  // Advance until the first overseas player comes onto the block
  let current = started;
  let guard = 0;
  let now = 2000;
  while (current.phase === 'LIVE' && current.currentPlayer && !current.currentPlayer.isOverseas && guard < 15) {
    manager.settleNow(created.roomCode, hostId, now);
    manager.tick(now + 3000);
    current = manager.getSnapshot(created.roomCode)!;
    now += 4000;
    guard++;
  }
  assert.equal(current.currentPlayer?.isOverseas, true);

  // MI wins first overseas player (filling maxOverseas = 1)
  manager.placeBid(created.roomCode, hostId, undefined, now);
  manager.settleNow(created.roomCode, hostId, now + 500);
  manager.tick(now + 5500);
  now += 6500;

  // Advance to next overseas player and verify bidding is blocked at 1/1
  current = manager.getSnapshot(created.roomCode)!;
  guard = 0;
  while (current.phase === 'LIVE' && current.currentPlayer && !current.currentPlayer.isOverseas && guard < 15) {
    manager.settleNow(created.roomCode, hostId, now);
    manager.tick(now + 3000);
    current = manager.getSnapshot(created.roomCode)!;
    now += 4000;
    guard++;
  }
  assert.equal(current.currentPlayer?.isOverseas, true);
  assert.throws(
    () => manager.placeBid(created.roomCode, hostId, undefined, now),
    /Overseas limit reached \(1\/1\)/
  );
});

test('Mega Auction RTM workflow: USE_RTM -> COUNTER_RAISE -> FINAL_MATCH awards player and deducts RTM card', () => {
  const manager = new RoomManager({ seedPublicRooms: false });
  const { clientId: hostId, snapshot: created } = manager.createRoom({
    hostName: 'MIHost',
    mode: 'mega',
    visibility: 'private',
    franchiseId: 'MI',
    rtmCardsPerTeam: 2,
  });

  const { clientId: cskId } = manager.joinRoom({
    roomCode: created.roomCode,
    name: 'CSKRival',
    franchiseId: 'CSK',
  });

  // Start auction and locate a former MI player (or test first player with formerFranchiseId)
  let current = manager.startAuction(created.roomCode, hostId, 1000);
  let now = 2000;
  let guard = 0;
  while (
    current.phase === 'LIVE' &&
    current.currentPlayer?.formerFranchiseId !== 'MI' &&
    guard < 40
  ) {
    manager.settleNow(created.roomCode, hostId, now);
    manager.tick(now + 3000);
    current = manager.getSnapshot(created.roomCode)!;
    now += 4000;
    guard++;
  }
  assert.equal(current.currentPlayer?.formerFranchiseId, 'MI');
  const rtmPlayer = current.currentPlayer!;

  // CSK wins the initial hammer
  manager.placeBid(created.roomCode, cskId, undefined, now);
  manager.settleNow(created.roomCode, hostId, now + 500);
  const rtmWindow = manager.getSnapshot(created.roomCode)!;

  assert.equal(rtmWindow.phase, 'RTM_DECISION');
  assert.equal(rtmWindow.rtmState?.step, 'ASK_RTM');
  assert.equal(rtmWindow.rtmState?.formerFranchiseId, 'MI');
  assert.equal(rtmWindow.rtmState?.highestBidderFranchiseId, 'CSK');

  // MI chooses USE_RTM -> moves to COUNTER_RAISE
  const afterUse = manager.respondRtm(created.roomCode, hostId, 'USE_RTM', undefined, now + 1000);
  assert.equal(afterUse.phase, 'RTM_DECISION');
  assert.equal(afterUse.rtmState?.step, 'COUNTER_RAISE');

  // CSK raises counter-bid to 5.0 Cr -> moves to FINAL_MATCH
  const afterRaise = manager.respondRtm(created.roomCode, cskId, 'RAISE_BID', 5.0, now + 1500);
  assert.equal(afterRaise.rtmState?.step, 'FINAL_MATCH');
  assert.equal(afterRaise.rtmState?.currentBidCr, 5.0);

  // MI matches final price -> sold to MI for 5.0 Cr, MI RTM cards decremented from 2 -> 1
  const afterMatch = manager.respondRtm(created.roomCode, hostId, 'MATCH_RTM', undefined, now + 2000);
  assert.equal(afterMatch.phase, 'HAMMER_RESULT');
  assert.equal(afterMatch.lastHammerResult?.status, 'SOLD');
  assert.equal(afterMatch.lastHammerResult?.franchiseId, 'MI');
  assert.equal(afterMatch.lastHammerResult?.priceCr, 5.0);
  assert.equal(afterMatch.lastHammerResult?.rtmUsed, true);
  assert.equal(afterMatch.franchises.MI.rtmCardsRemaining, 1);
  assert.equal(afterMatch.soldIds.includes(rtmPlayer.id), true);
});

test('Accelerated Round allows nominating later-set players and skips already-sold players cleanly', () => {
  const manager = new RoomManager({ seedPublicRooms: false });
  const { clientId: hostId, snapshot: created } = manager.createRoom({
    hostName: 'Host',
    mode: 'mini_2027',
    visibility: 'private',
    franchiseId: 'RCB',
  });

  manager.startAuction(created.roomCode, hostId, 1000);
  const accelerated = manager.toggleAcceleratedRound(created.roomCode, hostId, true, 1500);
  assert.equal(accelerated.isAcceleratedRound, true);

  // Nominate a player further down the pool (index 10)
  const pool = getPoolForMode('mini_2027');
  const lateTarget = pool[10];

  const afterNom = manager.nominatePlayer(created.roomCode, hostId, lateTarget.id, 2000);
  assert.deepEqual(afterNom.acceleratedQueue, [lateTarget.id]);

  // Settle current player unsold and advance -> nominated player must come onto the block next
  manager.settleNow(created.roomCode, hostId, 2500);
  manager.tick(5500);
  const onBlock = manager.getSnapshot(created.roomCode)!;
  assert.equal(onBlock.phase, 'LIVE');
  assert.equal(onBlock.currentPlayer?.id, lateTarget.id);
  assert.equal(onBlock.acceleratedQueue.length, 0);
});

test('Non-host franchise owners can toggle Nominate Next and nominate players while spectators cannot', () => {
  const manager = new RoomManager({ seedPublicRooms: false });
  const { clientId: hostId, snapshot: created } = manager.createRoom({
    hostName: 'Host',
    mode: 'mini_2027',
    visibility: 'private',
    franchiseId: 'RCB',
  });
  const { clientId: guestId } = manager.joinRoom({
    roomCode: created.roomCode,
    name: 'Guest Owner',
    franchiseId: 'CSK',
    asSpectator: false,
  });
  const { clientId: specId } = manager.joinRoom({
    roomCode: created.roomCode,
    name: 'Watcher',
    franchiseId: null,
    asSpectator: true,
  });

  manager.startAuction(created.roomCode, hostId, 1000);
  const pool = getPoolForMode('mini_2027');
  const targetA = pool[12];
  const targetB = pool[15];

  // Guest owner can nominate directly even when Nominate Next is off
  const nomDirect = manager.nominatePlayer(created.roomCode, guestId, targetA.id, 1500);
  assert.deepEqual(nomDirect.acceleratedQueue, [targetA.id]);

  // Guest owner can toggle Nominate Next ON and nominate another player
  const toggledOn = manager.toggleAcceleratedRound(created.roomCode, guestId, true, 1600);
  assert.equal(toggledOn.isAcceleratedRound, true);
  const nomSecond = manager.nominatePlayer(created.roomCode, guestId, targetB.id, 1700);
  assert.deepEqual(nomSecond.acceleratedQueue, [targetA.id, targetB.id]);

  // Spectator cannot toggle or nominate
  assert.throws(
    () => manager.toggleAcceleratedRound(created.roomCode, specId, false, 1800),
    /Only franchise owners/i
  );
  assert.throws(
    () => manager.nominatePlayer(created.roomCode, specId, pool[18].id, 1850),
    /Only franchise owners/i
  );
});

test('confirmPlayingXI syncs locked lineups and ratings server-side, auto-confirms CPUs, and blocks edits/others', () => {
  const manager = new RoomManager({ seedPublicRooms: false });
  const { clientId: hostId, snapshot: created } = manager.createRoom({
    hostName: 'Host',
    mode: 'mini_2027',
    visibility: 'private',
    franchiseId: 'MI',
  });
  const { clientId: guestId } = manager.joinRoom({
    roomCode: created.roomCode,
    name: 'Guest',
    franchiseId: 'CSK',
    asSpectator: false,
  });
  const { clientId: specId } = manager.joinRoom({
    roomCode: created.roomCode,
    name: 'Spec',
    franchiseId: null,
    asSpectator: true,
  });

  manager.startAuction(created.roomCode, hostId, 1000);
  const completed = manager.endAuction(created.roomCode, hostId, 2000);

  // All 8 CPU teams auto-confirm on completion; human MI & CSK stay pending
  assert.equal(completed.confirmedLineups.MI, undefined);
  assert.equal(completed.confirmedLineups.CSK, undefined);
  assert.equal(completed.confirmedLineups.RCB?.isCpuAuto, true);
  assert.equal(Object.keys(completed.confirmedLineups).length, 8);

  const miRoster = completed.franchises.MI.retainedPlayers;
  const cskRoster = completed.franchises.CSK.retainedPlayers;

  // Spectator & other owner cannot confirm MI
  assert.throws(
    () =>
      manager.confirmPlayingXI(created.roomCode, specId, {
        franchiseId: 'MI',
        xiIds: miRoster.map((p) => p.id),
        impactBatSecondId: null,
        impactBowlSecondId: null,
      }),
    /Only this franchise owner/i
  );
  assert.throws(
    () =>
      manager.confirmPlayingXI(created.roomCode, guestId, {
        franchiseId: 'MI',
        xiIds: miRoster.map((p) => p.id),
        impactBatSecondId: null,
        impactBowlSecondId: null,
      }),
    /Only this franchise owner/i
  );

  // Host confirms MI -> server computes authoritative rating and broadcasts
  const afterHost = manager.confirmPlayingXI(
    created.roomCode,
    hostId,
    {
      franchiseId: 'MI',
      xiIds: miRoster.map((p) => p.id),
      impactBatSecondId: null,
      impactBowlSecondId: null,
    },
    3000
  );
  assert.ok(afterHost.confirmedLineups.MI);
  assert.equal(afterHost.confirmedLineups.MI.confirmedByName, 'Host');
  assert.equal(afterHost.confirmedLineups.MI.isCpuAuto, false);
  assert.ok(afterHost.confirmedLineups.MI.overallScore >= 1 && afterHost.confirmedLineups.MI.overallScore <= 10);
  assert.ok(afterHost.confirmedLineups.MI.criteriaScores);
  assert.equal(Object.keys(afterHost.confirmedLineups.MI.criteriaScores!).length, 9);
  assert.ok(afterHost.confirmedLineups.RCB?.criteriaScores);
  assert.equal(Object.keys(afterHost.confirmedLineups.RCB!.criteriaScores!).length, 9);

  // Guest confirms CSK -> now 10/10 confirmed
  const afterGuest = manager.confirmPlayingXI(
    created.roomCode,
    guestId,
    {
      franchiseId: 'CSK',
      xiIds: cskRoster.map((p) => p.id),
      impactBatSecondId: null,
      impactBowlSecondId: null,
    },
    4000
  );
  assert.equal(Object.keys(afterGuest.confirmedLineups).length, 10);

  // Re-confirming CSK by non-host owner is permanently blocked
  assert.throws(
    () =>
      manager.confirmPlayingXI(created.roomCode, guestId, {
        franchiseId: 'CSK',
        xiIds: cskRoster.map((p) => p.id).reverse(),
        impactBatSecondId: null,
        impactBowlSecondId: null,
      }),
    /already confirmed and locked/i
  );

  // Export preserves confirmedLineups
  const exported = manager.exportRoomSession(created.roomCode, hostId, 5000);
  assert.equal(Object.keys(exported.confirmedLineups ?? {}).length, 10);
});

test('getRoomInvitePreview returns live taken/open franchises for private invite links and null when missing', () => {
  const manager = new RoomManager({ seedPublicRooms: false });
  const { snapshot: created } = manager.createRoom({
    hostName: 'Host',
    roomName: 'Private Friends Table',
    mode: 'mini_2027',
    visibility: 'private',
    franchiseId: 'MI',
  });
  manager.joinRoom({
    roomCode: created.roomCode,
    name: 'Arjun',
    franchiseId: 'RCB',
    asSpectator: false,
  });

  const preview = manager.getRoomInvitePreview(created.roomCode.toLowerCase());
  assert.ok(preview);
  assert.equal(preview.roomName, 'Private Friends Table');
  assert.equal(preview.hostName, 'Host');
  assert.equal(preview.franchises.length, 10);

  const mi = preview.franchises.find((f) => f.franchiseId === 'MI')!;
  const rcb = preview.franchises.find((f) => f.franchiseId === 'RCB')!;
  const csk = preview.franchises.find((f) => f.franchiseId === 'CSK')!;
  assert.equal(mi.isTaken, true);
  assert.equal(mi.ownerName, 'Host');
  assert.equal(rcb.isTaken, true);
  assert.equal(rcb.ownerName, 'Arjun');
  assert.equal(csk.isTaken, false);
  assert.equal(csk.ownerName, null);

  assert.equal(manager.getRoomInvitePreview('ZZZZZZ'), null);
});

test('Host can export a paused/saved session and resume it with full state intact', () => {
  const manager = new RoomManager({ seedPublicRooms: false });
  const { clientId: hostId, snapshot: created } = manager.createRoom({
    hostName: 'Saver',
    roomName: 'Weekend Mega',
    mode: 'mega',
    visibility: 'private',
    franchiseId: 'GT',
    rtmCardsPerTeam: 3,
  });

  manager.setCpuAutoFill(created.roomCode, hostId, false);
  const live = manager.startAuction(created.roomCode, hostId, 1000);
  const player1 = live.currentPlayer!;
  manager.placeBid(created.roomCode, hostId, undefined, 2000);
  manager.settleNow(created.roomCode, hostId, 2500);
  // Skip RTM if triggered by settling or declining
  let snap = manager.getSnapshot(created.roomCode)!;
  if (snap.phase === 'RTM_DECISION') {
    manager.respondRtm(created.roomCode, hostId, 'DECLINE_RTM', undefined, 2600);
  }
  manager.tick(5000);

  const saved = manager.exportRoomSession(created.roomCode, hostId, 6000);
  assert.equal(saved.savedFromPhase, 'PAUSED');
  assert.equal(saved.soldIds.includes(player1.id), true);
  assert.equal(saved.rtmCardsPerTeam, 3);
  assert.equal(saved.franchises.GT.boughtPlayers.length, 1);

  const resumed = manager.resumeSavedSession({
    hostName: 'Saver',
    franchiseId: 'GT',
    session: saved,
  });
  assert.notEqual(resumed.snapshot.roomCode, created.roomCode);
  assert.equal(resumed.snapshot.phase, 'PAUSED');
  assert.equal(resumed.snapshot.roomName, 'Weekend Mega');
  assert.equal(resumed.snapshot.soldIds.includes(player1.id), true);
  assert.equal(resumed.snapshot.franchises.GT.boughtPlayers.length, 1);
  assert.equal(resumed.snapshot.franchises.GT.purseRemainingCr, saved.franchises.GT.purseRemainingCr);
  assert.equal(resumed.snapshot.rtmCardsPerTeam, 3);
  assert.equal(
    Object.values(resumed.snapshot.franchises).every((f) => !f.isCpu),
    true
  );
});

test('Legends + Mega Auction initializes 525 players across 45 sets, ₹140 Cr purse, 2 RTM cards, and seeds LGND27 public room', () => {
  const manager = new RoomManager({ seedPublicRooms: true });
  const publicRooms = manager.getPublicRooms();
  const legendsPublic = publicRooms.find((r) => r.roomCode === 'LGND27');
  assert.ok(legendsPublic);
  assert.equal(legendsPublic.mode, 'mega_legends');

  const { snapshot } = manager.createRoom({
    hostName: 'LegendHost',
    mode: 'mega_legends',
    visibility: 'private',
    franchiseId: 'MI',
  });

  assert.equal(snapshot.totalPoolCount, 525);
  assert.equal(snapshot.totalSets, 45);
  assert.equal(snapshot.totalPurseCr, 140);
  assert.equal(snapshot.rtmCardsPerTeam, 2);
  assert.equal(snapshot.franchises.MI.initialPurseCr, 140);
  assert.equal(snapshot.franchises.MI.purseRemainingCr, 140);
  assert.equal(snapshot.franchises.MI.retainedPlayers.length, 0);
  assert.equal(snapshot.franchises.MI.rtmCardsRemaining, 2);
});

test('Mid-auction trading supports player + cash deals, agree/disagree, feedback comments, and atomic roster/purse transfers', () => {
  const manager = new RoomManager({ seedPublicRooms: false });
  const { clientId: miHostId, snapshot: created } = manager.createRoom({
    hostName: 'MIHost',
    mode: 'mini_2027',
    visibility: 'private',
    franchiseId: 'MI',
  });
  const { clientId: cskId } = manager.joinRoom({
    roomCode: created.roomCode,
    name: 'CSKManager',
    franchiseId: 'CSK',
  });

  manager.startAuction(created.roomCode, miHostId, 1000);

  const live = manager.getSnapshot(created.roomCode)!;
  const miRetainedPlayer = live.franchises.MI.retainedPlayers[0];
  const cskRetainedPlayer = live.franchises.CSK.retainedPlayers[0];
  const miPurseBefore = live.franchises.MI.purseRemainingCr;
  const cskPurseBefore = live.franchises.CSK.purseRemainingCr;

  // MI proposes a swap + ₹2.00 Cr extra cash
  const afterPropose = manager.proposeTrade(created.roomCode, miHostId, {
    toFranchiseId: 'CSK',
    offeredPlayerIds: [miRetainedPlayer.id],
    requestedPlayerIds: [cskRetainedPlayer.id],
    cashAdjustmentCr: 2.0,
    note: 'Offering +₹2 Cr for your star',
  });
  assert.equal(afterPropose.trades.length, 1);
  const trade1 = afterPropose.trades[0];
  assert.equal(trade1.status, 'PENDING');
  assert.equal(trade1.comments.length, 1);

  // CSK posts feedback comment under deal, then disagrees with counter reason
  const afterComment = manager.commentTrade(created.roomCode, cskId, {
    tradeId: trade1.id,
    message: 'Need a bit more cash for a first-XI starter.',
  });
  assert.equal(afterComment.trades[0].comments.length, 2);

  // Sender cannot agree to their own deal
  assert.throws(
    () =>
      manager.respondTrade(created.roomCode, miHostId, {
        tradeId: trade1.id,
        decision: 'AGREE',
      }),
    /Only CSK/
  );

  const afterDisagree = manager.respondTrade(created.roomCode, cskId, {
    tradeId: trade1.id,
    decision: 'DISAGREE',
    comment: 'Make it +₹4.00 Cr cash and we agree.',
  });
  assert.equal(afterDisagree.trades[0].status, 'REJECTED');
  assert.equal(afterDisagree.trades[0].comments.length, 3);
  assert.equal(afterDisagree.franchises.MI.purseRemainingCr, miPurseBefore);

  // MI sends revised offer with +₹4.00 Cr and CSK agrees
  const afterRevised = manager.proposeTrade(created.roomCode, miHostId, {
    toFranchiseId: 'CSK',
    offeredPlayerIds: [miRetainedPlayer.id],
    requestedPlayerIds: [cskRetainedPlayer.id],
    cashAdjustmentCr: 4.0,
    note: 'Updated to +₹4 Cr per your feedback',
  });
  const trade2 = afterRevised.trades[0];
  const afterAgree = manager.respondTrade(created.roomCode, cskId, {
    tradeId: trade2.id,
    decision: 'AGREE',
    comment: 'Deal sealed!',
  });

  assert.equal(afterAgree.trades[0].status, 'ACCEPTED');
  assert.equal(afterAgree.franchises.MI.purseRemainingCr, Number((miPurseBefore - 4.0).toFixed(2)));
  assert.equal(afterAgree.franchises.CSK.purseRemainingCr, Number((cskPurseBefore + 4.0).toFixed(2)));
  assert.equal(
    afterAgree.franchises.MI.retainedPlayers.some((p) => p.id === cskRetainedPlayer.id),
    true
  );
  assert.equal(
    afterAgree.franchises.CSK.retainedPlayers.some((p) => p.id === miRetainedPlayer.id),
    true
  );
});

test('Mid-auction trading supports pure cash buyouts, blocks overseas cap violations, and auto-cancels conflicting deals', () => {
  const manager = new RoomManager({ seedPublicRooms: false });
  const { clientId: miHostId, snapshot: created } = manager.createRoom({
    hostName: 'MIHost',
    mode: 'mini_2027',
    visibility: 'private',
    franchiseId: 'MI',
    maxOverseas: 3,
  });
  const { clientId: rcbId } = manager.joinRoom({
    roomCode: created.roomCode,
    name: 'RCBManager',
    franchiseId: 'RCB',
  });
  const { clientId: kkrId } = manager.joinRoom({
    roomCode: created.roomCode,
    name: 'KKRManager',
    franchiseId: 'KKR',
  });

  manager.startAuction(created.roomCode, miHostId, 1000);
  const live = manager.getSnapshot(created.roomCode)!;

  // MI already has 3 overseas retained (or check a trade pushing over maxOverseas = 3)
  const miOverseasCount = live.franchises.MI.retainedPlayers.filter((p) => p.isOverseas).length;
  const rcbOverseas = live.franchises.RCB.retainedPlayers.find((p) => p.isOverseas);
  if (rcbOverseas && miOverseasCount >= 3) {
    assert.throws(
      () =>
        manager.proposeTrade(created.roomCode, miHostId, {
          toFranchiseId: 'RCB',
          offeredPlayerIds: [],
          requestedPlayerIds: [rcbOverseas.id],
          cashAdjustmentCr: 3.0,
        }),
      /overseas limit/i
    );
  }

  // Pure cash buyout for an Indian player between MI and RCB, competing with KKR offer
  const rcbIndian = live.franchises.RCB.retainedPlayers.find((p) => !p.isOverseas)!;
  assert.ok(rcbIndian);

  const t1Snap = manager.proposeTrade(created.roomCode, miHostId, {
    toFranchiseId: 'RCB',
    offeredPlayerIds: [],
    requestedPlayerIds: [rcbIndian.id],
    cashAdjustmentCr: 6.0,
  });
  const miTradeId = t1Snap.trades[0].id;

  const t2Snap = manager.proposeTrade(created.roomCode, kkrId, {
    toFranchiseId: 'RCB',
    offeredPlayerIds: [],
    requestedPlayerIds: [rcbIndian.id],
    cashAdjustmentCr: 5.0,
  });
  const kkrTradeId = t2Snap.trades[0].id;

  const afterMiAccept = manager.respondTrade(created.roomCode, rcbId, {
    tradeId: miTradeId,
    decision: 'AGREE',
  });

  const resolvedMi = afterMiAccept.trades.find((t) => t.id === miTradeId)!;
  const cancelledKkr = afterMiAccept.trades.find((t) => t.id === kkrTradeId)!;
  assert.equal(resolvedMi.status, 'ACCEPTED');
  assert.equal(cancelledKkr.status, 'CANCELLED');
  assert.equal(
    afterMiAccept.franchises.MI.retainedPlayers.some((p) => p.id === rcbIndian.id),
    true
  );
});

test('CPU rival evaluates incoming trade offers with accept or counter-feedback comments', () => {
  const manager = new RoomManager({ seedPublicRooms: false });
  const { clientId: miHostId, snapshot: created } = manager.createRoom({
    hostName: 'MIHost',
    mode: 'mini_2027',
    visibility: 'private',
    franchiseId: 'MI',
  });
  manager.setCpuAutoFill(created.roomCode, miHostId, true);
  manager.startAuction(created.roomCode, miHostId, 1000);

  const live = manager.getSnapshot(created.roomCode)!;
  const cskTarget = live.franchises.CSK.retainedPlayers[0];

  // Lowball cash-only offer -> CPU disagrees with counter feedback
  manager.proposeTrade(created.roomCode, miHostId, {
    toFranchiseId: 'CSK',
    offeredPlayerIds: [],
    requestedPlayerIds: [cskTarget.id],
    cashAdjustmentCr: 0.5,
  }, 2000);
  manager.tick(3500);

  const afterLowball = manager.getSnapshot(created.roomCode)!;
  assert.equal(afterLowball.trades[0].status, 'REJECTED');
  assert.match(afterLowball.trades[0].comments.at(-1)?.message ?? '', /Counter feedback/);

  // Fair cash-only buyout -> CPU agrees
  const targetValue = cskTarget.retainedPriceCr ?? cskTarget.basePriceCr;
  manager.proposeTrade(created.roomCode, miHostId, {
    toFranchiseId: 'CSK',
    offeredPlayerIds: [],
    requestedPlayerIds: [cskTarget.id],
    cashAdjustmentCr: targetValue,
  }, 4000);
  manager.tick(5500);

  const afterFair = manager.getSnapshot(created.roomCode)!;
  assert.equal(afterFair.trades[0].status, 'ACCEPTED');
});

test('Disconnected seat is released after 2-minute grace period and empty user-created public rooms are deleted', () => {
  const manager = new RoomManager({ seedPublicRooms: false });
  const { clientId: hostId, snapshot: created } = manager.createRoom({
    hostName: 'HostOne',
    mode: 'mini_2027',
    visibility: 'public',
    franchiseId: 'MI',
  });
  const { clientId: cskId } = manager.joinRoom({
    roomCode: created.roomCode,
    name: 'RivalTwo',
    franchiseId: 'CSK',
  });

  assert.equal(manager.getPublicRooms().length, 1);

  // Rival disconnects at t=10_000 -> marked offline, seat stays held during grace period
  manager.disconnectClient(created.roomCode, cskId, 10_000);
  const offlineSnap = manager.getSnapshot(created.roomCode)!;
  assert.equal(offlineSnap.participants.find((p) => p.clientId === cskId)?.isConnected, false);
  assert.equal(offlineSnap.participants.find((p) => p.clientId === hostId)?.isConnected, true);

  // Rival reconnects -> marked online again without mutating earlier offlineSnap
  const reconnectedSnap = manager.reconnectClient(created.roomCode, cskId, 15_000)!;
  assert.equal(reconnectedSnap.participants.find((p) => p.clientId === cskId)?.isConnected, true);
  assert.equal(offlineSnap.participants.find((p) => p.clientId === cskId)?.isConnected, false);

  // Rival disconnects again at t=16_000 -> seat stays held < 120s
  manager.disconnectClient(created.roomCode, cskId, 16_000);
  manager.cleanupIdleRooms(100_000); // 84s elapsed (< 120s)
  let snap = manager.getSnapshot(created.roomCode)!;
  assert.equal(snap.franchises.CSK.ownerClientId, cskId);
  assert.equal(snap.participants.length, 2);
  assert.equal(snap.participants.find((p) => p.clientId === cskId)?.isConnected, false);

  // At t=140_000 (>= 120s elapsed since t=16_000) -> Rival seat is released cleanly back to CPU rival
  manager.cleanupIdleRooms(140_000);
  snap = manager.getSnapshot(created.roomCode)!;
  assert.equal(snap.franchises.CSK.ownerClientId, null);
  assert.equal(snap.franchises.CSK.isCpu, true);
  assert.equal(snap.franchises.CSK.ownerName, 'CSK CPU Rival');
  assert.equal(snap.participants.length, 1);

  // When host explicitly leaves the empty user-created public room, it is deleted from Public Rooms
  manager.leaveRoom(created.roomCode, hostId, 135_000);
  assert.equal(manager.getSnapshot(created.roomCode), null);
  assert.equal(manager.getPublicRooms().length, 0);
});

test('Seeded open public rooms reset cleanly to LOBBY when all participants leave or time out', () => {
  const manager = new RoomManager({ seedPublicRooms: true });
  const { clientId: player1 } = manager.joinRoom({
    roomCode: 'IPL27M',
    name: 'TableHost',
    franchiseId: 'RCB',
  });

  manager.startAuction('IPL27M', player1, 1000);
  manager.placeBid('IPL27M', player1, undefined, 2000);
  manager.settleNow('IPL27M', player1, 2500);
  manager.tick(7500);

  let live = manager.getSnapshot('IPL27M')!;
  assert.equal(live.phase, 'LIVE');
  assert.equal(live.franchises.RCB.ownerClientId, player1);

  // If participant leaves or times out, seeded public table resets back to fresh open LOBBY
  manager.disconnectClient('IPL27M', player1, 10_000);
  manager.cleanupIdleRooms(135_000);

  const reset = manager.getSnapshot('IPL27M')!;
  assert.ok(reset);
  assert.equal(reset.phase, 'LOBBY');
  assert.equal(reset.hostClientId, '');
  assert.equal(reset.soldIds.length, 0);
  assert.equal(reset.participants.length, 0);
  assert.equal(reset.franchises.RCB.ownerClientId, null);

  const summary = manager.getPublicRooms().find((r) => r.roomCode === 'IPL27M')!;
  assert.equal(summary.phase, 'LOBBY');
  assert.equal(summary.franchisesTaken, 0);
  assert.equal(Object.values(reset.franchises).every((f) => f.isCpu), true);
});

test('CPU AI bots are enabled by default in newly created and seeded rooms and can be toggled off by host', () => {
  const manager = new RoomManager({ seedPublicRooms: true });

  // Seeded public lobby starts with all 10 seats filled by CPU rivals while human taken count is 0
  const seededSnap = manager.getSnapshot('IPL27M')!;
  assert.equal(Object.values(seededSnap.franchises).filter((f) => f.isCpu).length, 10);
  assert.equal(manager.getPublicRooms().find((r) => r.roomCode === 'IPL27M')?.franchisesTaken, 0);

  // Newly created room fills the other 9 seats with CPU rivals automatically
  const { clientId: hostId, snapshot: created } = manager.createRoom({
    hostName: 'SoloHost',
    mode: 'mini_2027',
    visibility: 'public',
    franchiseId: 'MI',
  });
  const cpuSeats = Object.values(created.franchises).filter((f) => f.isCpu);
  assert.equal(cpuSeats.length, 9);
  assert.equal(created.franchises.MI.isCpu, false);
  assert.equal(created.franchises.CSK.isCpu, true);
  assert.equal(created.franchises.CSK.ownerName, 'CSK CPU Rival');
  assert.equal(
    manager.getPublicRooms().find((r) => r.roomCode === created.roomCode)?.franchisesTaken,
    1
  );

  // Host can toggle CPU bots off in the lobby, opening all unclaimed seats
  const toggledOff = manager.setCpuAutoFill(created.roomCode, hostId, false);
  assert.equal(Object.values(toggledOff.franchises).every((f) => !f.isCpu), true);
  assert.equal(toggledOff.franchises.CSK.ownerName, null);

  // Host can toggle CPU bots back on and start auction; CPU rival places an auto-bid on tick
  const toggledOn = manager.setCpuAutoFill(created.roomCode, hostId, true);
  assert.equal(Object.values(toggledOn.franchises).filter((f) => f.isCpu).length, 9);

  manager.startAuction(created.roomCode, hostId, 1000);
  manager.tick(6500);
  const afterCpuTick = manager.getSnapshot(created.roomCode)!;
  assert.ok(afterCpuTick.currentBidCr !== null);
  assert.ok(afterCpuTick.highestBidderFranchiseId !== null);
  assert.notEqual(afterCpuTick.highestBidderFranchiseId, 'MI');

  // Chat messages preserve sender clientId and franchise metadata
  const afterChat = manager.addChatMessage(created.roomCode, hostId, 'Good luck everyone!');
  const chatEvent = afterChat.feed.find((ev) => ev.type === 'chat');
  assert.equal(chatEvent?.clientId, hostId);
  assert.equal(chatEvent?.franchiseId, 'MI');
  assert.equal(chatEvent?.ownerName, 'SoloHost');
});

test('Mid-game join auto-assigns an open CPU team if chosen team is taken, and offline owners reclaim their exact team by name or reconnect', () => {
  const manager = new RoomManager({ seedPublicRooms: false });
  const { clientId: hostId, snapshot: created } = manager.createRoom({
    hostName: 'HostAryan',
    mode: 'mini_2027',
    visibility: 'public',
    franchiseId: 'MI',
  });

  manager.startAuction(created.roomCode, hostId, 1000);

  // Vikram joins mid-game leaving default MI selected -> auto-assigned to CSK (replacing CSK CPU bot)
  const { clientId: vikramId, snapshot: joinedLive } = manager.joinRoom({
    roomCode: created.roomCode,
    name: 'Vikram',
    franchiseId: 'MI',
  });
  assert.equal(joinedLive.franchises.MI.ownerClientId, hostId);
  assert.equal(joinedLive.franchises.CSK.ownerClientId, vikramId);
  assert.equal(joinedLive.franchises.CSK.isCpu, false);
  assert.equal(joinedLive.franchises.CSK.ownerName, 'Vikram');

  // Calling reconnectClient with onlyIfOffline while Vikram is online does not hijack
  assert.equal(
    manager.reconnectClient(created.roomCode, vikramId, 2000, { onlyIfOffline: true }),
    null
  );

  // Vikram closes tab -> marked offline while CSK seat stays reserved
  manager.disconnectClient(created.roomCode, vikramId, 3000);
  const offlineSnap = manager.getSnapshot(created.roomCode)!;
  assert.equal(offlineSnap.participants.find((p) => p.clientId === vikramId)?.isConnected, false);

  // Vikram rejoins from another device/tab using matching name (even with default MI selected) -> reclaims CSK
  const reclaimed = manager.joinRoom({
    roomCode: created.roomCode,
    name: 'vikram',
    franchiseId: 'MI',
  });
  assert.equal(reclaimed.clientId, vikramId);
  assert.equal(reclaimed.snapshot.franchises.CSK.ownerClientId, vikramId);
  assert.equal(reclaimed.snapshot.participants.find((p) => p.clientId === vikramId)?.isConnected, true);

  // Calling reconnectClient with onlyIfOffline works when offline
  manager.disconnectClient(created.roomCode, vikramId, 4000);
  const restored = manager.reconnectClient(created.roomCode, vikramId, 5000, { onlyIfOffline: true });
  assert.ok(restored);
  assert.equal(restored.participants.find((p) => p.clientId === vikramId)?.isConnected, true);
});

test('rejoinOrResumeSavedSession reclaims exact live seat even when all 10 seats are full or old socket is still connected', () => {
  const manager = new RoomManager({ seedPublicRooms: false });
  const { clientId: hostId, snapshot: created } = manager.createRoom({
    hostName: 'Host',
    roomName: "keet's Legends + Mega Room",
    mode: 'mega_legends',
    visibility: 'private',
    franchiseId: 'MI',
  });

  // Fill remaining 9 seats with real human players (including keet on CSK)
  const remainingTeams = ['CSK', 'RCB', 'KKR', 'DC', 'PBKS', 'RR', 'SRH', 'GT', 'LSG'] as const;
  let keetId = '';
  for (const fid of remainingTeams) {
    const joined = manager.joinRoom({
      roomCode: created.roomCode,
      name: fid === 'CSK' ? 'keet' : `Owner_${fid}`,
      franchiseId: fid,
    });
    if (fid === 'CSK') keetId = joined.clientId;
  }

  manager.startAuction(created.roomCode, hostId, 1000);
  const exported = manager.exportRoomSession(created.roomCode, hostId, 2000);
  const keetSavedSession = {
    ...exported,
    myFranchiseId: 'CSK' as const,
    myOwnerName: 'keet',
    myClientId: keetId,
    sourceType: 'auto' as const,
  };

  // 1. Even if keet's old zombie socket is STILL marked isConnected=true inside a 10/10 full room,
  // clicking Resume reclaims keet's EXACT live seat (not "team is filled" or a clone room!)
  const viaClientId = manager.rejoinOrResumeSavedSession({
    hostName: 'Auction Host',
    franchiseId: 'MI',
    session: keetSavedSession,
  });
  assert.equal(viaClientId.rejoinedLive, true);
  assert.equal(viaClientId.snapshot.roomCode, created.roomCode);
  assert.equal(viaClientId.clientId, keetId);
  assert.equal(viaClientId.snapshot.franchises.CSK.ownerClientId, keetId);

  // 2. Older saved session WITHOUT myClientId still matches exact franchise + owner name in a 10/10 full room
  const viaNameAndTeam = manager.rejoinOrResumeSavedSession({
    hostName: 'Auction Host',
    franchiseId: 'MI',
    session: { ...keetSavedSession, myClientId: undefined },
  });
  assert.equal(viaNameAndTeam.rejoinedLive, true);
  assert.equal(viaNameAndTeam.snapshot.roomCode, created.roomCode);
  assert.equal(viaNameAndTeam.clientId, keetId);

  // 3. After accidental Leave Room (seat handed back to CPU), clicking Resume rejoins live room & reclaims CSK
  manager.leaveRoom(created.roomCode, keetId, 3000);
  assert.equal(manager.getSnapshot(created.roomCode)?.franchises.CSK.ownerClientId, null);
  const afterLeave = manager.rejoinOrResumeSavedSession({
    hostName: 'Auction Host',
    franchiseId: 'MI',
    session: keetSavedSession,
  });
  assert.equal(afterLeave.rejoinedLive, true);
  assert.equal(afterLeave.snapshot.roomCode, created.roomCode);
  assert.equal(afterLeave.snapshot.franchises.CSK.ownerName, 'keet');
  assert.equal(afterLeave.snapshot.franchises.CSK.ownerClientId, afterLeave.clientId);

  // 4. Imported JSON always opens a fresh standalone room even when sourceRoomCode is live
  const importedResume = manager.rejoinOrResumeSavedSession({
    hostName: 'keet',
    franchiseId: 'CSK',
    session: { ...keetSavedSession, sourceType: 'imported' },
  });
  assert.equal(importedResume.rejoinedLive, false);
  assert.notEqual(importedResume.snapshot.roomCode, created.roomCode);
  assert.equal(importedResume.snapshot.franchises.CSK.ownerName, 'keet');

  // 5. If original live room is gone (server restarted), clones cleanly preserving owner name & team
  const deadRoomResume = manager.rejoinOrResumeSavedSession({
    hostName: 'Auction Host',
    franchiseId: 'MI',
    session: { ...keetSavedSession, sourceRoomCode: 'DEAD99' },
  });
  assert.equal(deadRoomResume.rejoinedLive, false);
  assert.equal(deadRoomResume.snapshot.franchises.CSK.ownerName, 'keet');
});

test('restartRoom is host-only and resets squads/purses/bids to LOBBY while keeping everyone seated in the same room', () => {
  const manager = new RoomManager({ seedPublicRooms: false });
  const { clientId: hostId, snapshot: created } = manager.createRoom({
    hostName: 'Host',
    roomName: 'Rematch Table',
    mode: 'mega',
    visibility: 'private',
    franchiseId: 'MI',
    totalPurseCr: 150,
    rtmCardsPerTeam: 0,
    bidTimerSeconds: 10,
  });
  const { clientId: guestId } = manager.joinRoom({
    roomCode: created.roomCode,
    name: 'Arjun',
    franchiseId: 'CSK',
  });
  manager.setCpuAutoFill(created.roomCode, hostId, false);
  manager.startAuction(created.roomCode, hostId, 1000);

  // Sell player #1 to CSK
  const live = manager.getSnapshot(created.roomCode)!;
  const p1 = live.currentPlayer!;
  manager.placeBid(created.roomCode, guestId, 5.0, 2000);
  manager.settleNow(created.roomCode, hostId, 2500);
  manager.tick(5000);

  const afterSale = manager.getSnapshot(created.roomCode)!;
  assert.equal(afterSale.soldIds.includes(p1.id), true);
  assert.equal(afterSale.franchises.CSK.boughtPlayers.length, 1);
  assert.equal(afterSale.franchises.CSK.purseRemainingCr, 145);

  // Non-host cannot restart room
  assert.throws(() => manager.restartRoom(created.roomCode, guestId, 6000), /host/i);

  // Host restarts room -> same roomCode, same owners, clean LOBBY state
  const restarted = manager.restartRoom(created.roomCode, hostId, 6500);
  assert.equal(restarted.roomCode, created.roomCode);
  assert.equal(restarted.phase, 'LOBBY');
  assert.equal(restarted.totalPurseCr, 150);
  assert.equal(restarted.soldIds.length, 0);
  assert.equal(restarted.unsoldIds.length, 0);
  assert.equal(restarted.currentPlayerIndex, 0);
  assert.equal(restarted.currentBidCr, null);
  assert.equal(restarted.franchises.MI.ownerClientId, hostId);
  assert.equal(restarted.franchises.CSK.ownerClientId, guestId);
  assert.equal(restarted.franchises.CSK.boughtPlayers.length, 0);
  assert.equal(restarted.franchises.CSK.purseRemainingCr, 150);
  assert.equal(restarted.participants.length, 2);
});

test('rebidPlayer is host-only, refunds sold purse + RTM card, cancels pending trades, queues interrupted player, and supports unsold rebids', () => {
  const manager = new RoomManager({ seedPublicRooms: false });
  const { clientId: hostId, snapshot: created } = manager.createRoom({
    hostName: 'MIHost',
    mode: 'mega',
    visibility: 'private',
    franchiseId: 'MI',
    rtmCardsPerTeam: 2,
  });
  const { clientId: cskId } = manager.joinRoom({
    roomCode: created.roomCode,
    name: 'CSKOwner',
    franchiseId: 'CSK',
  });
  manager.setCpuAutoFill(created.roomCode, hostId, false);
  manager.startAuction(created.roomCode, hostId, 1000);

  // Find a former MI player for RTM sale + refund verification
  let now = 2000;
  let snap = manager.getSnapshot(created.roomCode)!;
  let guard = 0;
  while (snap.phase === 'LIVE' && snap.currentPlayer?.formerFranchiseId !== 'MI' && guard < 40) {
    manager.settleNow(created.roomCode, hostId, now);
    manager.tick(now + 3000);
    snap = manager.getSnapshot(created.roomCode)!;
    now += 4000;
    guard++;
  }
  const rtmPlayer = snap.currentPlayer!;
  assert.equal(rtmPlayer.formerFranchiseId, 'MI');

  // CSK bids 6 Cr -> MI matches via RTM -> MI buys for 6 Cr and loses 1 RTM card
  manager.placeBid(created.roomCode, cskId, 6.0, now);
  manager.settleNow(created.roomCode, hostId, now + 500);
  manager.respondRtm(created.roomCode, hostId, 'USE_RTM', undefined, now + 800);
  manager.respondRtm(created.roomCode, cskId, 'KEEP_BID', undefined, now + 1100);
  manager.tick(now + 6100);

  const afterRtmSale = manager.getSnapshot(created.roomCode)!;
  const interruptedPlayer = afterRtmSale.currentPlayer!;
  assert.notEqual(interruptedPlayer.id, rtmPlayer.id);
  assert.equal(afterRtmSale.franchises.MI.purseRemainingCr, 114);
  assert.equal(afterRtmSale.franchises.MI.rtmCardsRemaining, 1);
  assert.equal(afterRtmSale.soldIds.includes(rtmPlayer.id), true);

  // Create a pending trade from CSK requesting rtmPlayer from MI
  manager.proposeTrade(created.roomCode, cskId, {
    toFranchiseId: 'MI',
    offeredPlayerIds: [],
    requestedPlayerIds: [rtmPlayer.id],
    cashAdjustmentCr: 5.0,
  }, now + 4000);

  // Non-host cannot rebid
  assert.throws(
    () => manager.rebidPlayer(created.roomCode, cskId, rtmPlayer.id, now + 4100),
    /host/i
  );

  // Host triggers rebid -> MI refunded 6 Cr + 1 RTM card, pending trade cancelled, interrupted player queued next
  const afterRebid = manager.rebidPlayer(created.roomCode, hostId, rtmPlayer.id, now + 4200);
  assert.equal(afterRebid.phase, 'LIVE');
  assert.equal(afterRebid.currentPlayer?.id, rtmPlayer.id);
  assert.equal(afterRebid.currentBidCr, null);
  assert.equal(afterRebid.soldIds.includes(rtmPlayer.id), false);
  assert.equal(afterRebid.franchises.MI.boughtPlayers.length, 0);
  assert.equal(afterRebid.franchises.MI.purseRemainingCr, 120);
  assert.equal(afterRebid.franchises.MI.rtmCardsRemaining, 2);
  assert.equal(afterRebid.trades[0].status, 'CANCELLED');
  assert.equal(afterRebid.acceleratedQueue[0], interruptedPlayer.id);

  // End auction and confirm rebid reopens COMPLETED room and clears confirmed lineups
  manager.settleNow(created.roomCode, hostId, now + 5000);
  manager.tick(now + 8200);
  const completed = manager.endAuction(created.roomCode, hostId, now + 8500);
  assert.equal(completed.phase, 'COMPLETED');
  assert.equal(completed.unsoldIds.includes(rtmPlayer.id), true);

  const reopened = manager.rebidPlayer(created.roomCode, hostId, rtmPlayer.id, now + 9000);
  assert.equal(reopened.phase, 'LIVE');
  assert.equal(reopened.currentPlayer?.id, rtmPlayer.id);
  assert.equal(reopened.unsoldIds.includes(rtmPlayer.id), false);
  assert.equal(Object.keys(reopened.confirmedLineups).length, 0);
});

test('kickParticipant is host-only, blocks self-kick, removes user, restores seat, and setParticipantReady updates ready state', () => {
  const manager = new RoomManager({ seedPublicRooms: false });
  const { clientId: hostId, snapshot: created } = manager.createRoom({
    hostName: 'HostBoss',
    mode: 'mini_2027',
    visibility: 'private',
    franchiseId: 'MI',
  });
  const { clientId: guestId } = manager.joinRoom({
    roomCode: created.roomCode,
    name: 'RivalGuest',
    franchiseId: 'CSK',
  });
  const { clientId: specId } = manager.joinRoom({
    roomCode: created.roomCode,
    name: 'SpecViewer',
    franchiseId: null,
    asSpectator: true,
  });

  // setParticipantReady toggles isReady on snapshot
  const readySnap = manager.setParticipantReady(created.roomCode, guestId, true, 1200);
  assert.equal(readySnap.participants.find((p) => p.clientId === guestId)?.isReady, true);
  assert.equal(readySnap.participants.find((p) => p.clientId === hostId)?.isReady, undefined);

  // Non-host cannot kick
  assert.throws(
    () => manager.kickParticipant(created.roomCode, guestId, specId, 1300),
    /host/i
  );

  // Host cannot kick self
  assert.throws(
    () => manager.kickParticipant(created.roomCode, hostId, hostId, 1400),
    /cannot kick yourself/i
  );

  // With cpuAutoFill=true (default), kicking CSK owner hands seat back to CPU rival
  const { targetName, snapshot: afterKickCpu } = manager.kickParticipant(
    created.roomCode,
    hostId,
    guestId,
    1500
  );
  assert.equal(targetName, 'RivalGuest');
  assert.equal(afterKickCpu.participants.some((p) => p.clientId === guestId), false);
  assert.equal(afterKickCpu.franchises.CSK.ownerClientId, null);
  assert.equal(afterKickCpu.franchises.CSK.isCpu, true);
  assert.equal(afterKickCpu.franchises.CSK.ownerName, 'CSK CPU Rival');
  assert.match(afterKickCpu.feed[0]?.message ?? '', /removed RivalGuest.*from the room/i);

  // Disable cpuAutoFill, join another owner, kick them -> seat becomes open (null)
  manager.setCpuAutoFill(created.roomCode, hostId, false);
  const { clientId: tempId } = manager.joinRoom({
    roomCode: created.roomCode,
    name: 'TempOwner',
    franchiseId: 'RCB',
  });
  const { snapshot: afterKickOpen } = manager.kickParticipant(
    created.roomCode,
    hostId,
    tempId,
    1800
  );
  assert.equal(afterKickOpen.participants.some((p) => p.clientId === tempId), false);
  assert.equal(afterKickOpen.franchises.RCB.ownerClientId, null);
  assert.equal(afterKickOpen.franchises.RCB.isCpu, false);
  assert.equal(afterKickOpen.franchises.RCB.ownerName, null);

  // Host can also kick spectators and even after ending the auction (COMPLETED)
  manager.startAuction(created.roomCode, hostId, 2000);
  manager.endAuction(created.roomCode, hostId, 2500);
  const { snapshot: afterSpecKick } = manager.kickParticipant(
    created.roomCode,
    hostId,
    specId,
    2600
  );
  assert.equal(afterSpecKick.participants.some((p) => p.clientId === specId), false);
  assert.equal(afterSpecKick.participants.length, 1);

  // Post-auction chat still works in COMPLETED phase
  const afterChat = manager.addChatMessage(created.roomCode, hostId, 'GG everyone!');
  assert.equal(afterChat.feed[0]?.type, 'chat');
  assert.equal(afterChat.feed[0]?.message, 'GG everyone!');
});

test('Host can customize any live user final Best Playing XI + Impact Subs before or after confirmation while non-host and CPU squads stay locked', () => {
  const manager = new RoomManager({ seedPublicRooms: false });
  const { clientId: hostId, snapshot: created } = manager.createRoom({
    hostName: 'Aryan',
    mode: 'mini_2027',
    visibility: 'private',
    franchiseId: 'MI',
  });
  const { clientId: guestId } = manager.joinRoom({
    roomCode: created.roomCode,
    name: 'Vikram',
    franchiseId: 'CSK',
  });

  manager.startAuction(created.roomCode, hostId, 1000);
  const completed = manager.endAuction(created.roomCode, hostId, 2000);

  const miRoster = completed.franchises.MI.retainedPlayers;
  const cskRoster = completed.franchises.CSK.retainedPlayers;
  const rcbRoster = completed.franchises.RCB.retainedPlayers;
  assert.equal(completed.franchises.RCB.isCpu, true);
  assert.equal(completed.confirmedLineups.RCB?.isCpuAuto, true);

  // Host CANNOT edit a CPU auto-confirmed rival squad (RCB)
  assert.throws(
    () =>
      manager.confirmPlayingXI(created.roomCode, hostId, {
        franchiseId: 'RCB',
        xiIds: rcbRoster.map((p) => p.id),
        impactBatSecondId: null,
        impactBowlSecondId: null,
      }),
    /Only this franchise owner or the host/i
  );

  // Non-host owner CANNOT edit MI or CPU team RCB
  assert.throws(
    () =>
      manager.confirmPlayingXI(created.roomCode, guestId, {
        franchiseId: 'MI',
        xiIds: miRoster.map((p) => p.id),
        impactBatSecondId: null,
        impactBowlSecondId: null,
      }),
    /Only this franchise owner or the host/i
  );
  assert.throws(
    () =>
      manager.confirmPlayingXI(created.roomCode, guestId, {
        franchiseId: 'RCB',
        xiIds: rcbRoster.map((p) => p.id),
        impactBatSecondId: null,
        impactBowlSecondId: null,
      }),
    /Only this franchise owner or the host/i
  );

  // Host CAN customize & confirm another live user's (CSK) unconfirmed squad
  const cskXi1 = cskRoster.slice(0, 11).map((p) => p.id);
  const afterHostOnCsk1 = manager.confirmPlayingXI(
    created.roomCode,
    hostId,
    {
      franchiseId: 'CSK',
      xiIds: cskXi1,
      impactBatSecondId: null,
      impactBowlSecondId: null,
    },
    3000
  );
  assert.deepEqual(afterHostOnCsk1.confirmedLineups.CSK?.xiIds, cskXi1);
  assert.equal(afterHostOnCsk1.confirmedLineups.CSK?.isCpuAuto, false);
  assert.equal(afterHostOnCsk1.confirmedLineups.CSK?.confirmedByName, 'Aryan (Host)');
  assert.match(afterHostOnCsk1.feed[0]?.message ?? '', /Aryan \(Host\) updated CSK's Best XI \+ Impact/i);

  // Non-host owner (guestId) CANNOT re-confirm/edit their own locked squad
  assert.throws(
    () =>
      manager.confirmPlayingXI(created.roomCode, guestId, {
        franchiseId: 'CSK',
        xiIds: [...cskXi1].reverse(),
        impactBatSecondId: null,
        impactBowlSecondId: null,
      }),
    /already confirmed and locked/i
  );

  // Host CAN edit & re-save CSK even after it is confirmed (including Impact Sub)
  const cskXi2 = [...cskXi1].reverse();
  const cskImpactSub = cskRoster.length > 11 ? cskRoster[11].id : null;
  const afterHostOnCsk2 = manager.confirmPlayingXI(
    created.roomCode,
    hostId,
    {
      franchiseId: 'CSK',
      xiIds: cskXi2,
      impactBatSecondId: cskImpactSub,
      impactBowlSecondId: null,
    },
    4000
  );
  assert.deepEqual(afterHostOnCsk2.confirmedLineups.CSK?.xiIds, cskXi2);
  assert.equal(afterHostOnCsk2.confirmedLineups.CSK?.impactBatSecondId, cskImpactSub);
  assert.equal(afterHostOnCsk2.confirmedLineups.CSK?.confirmedByName, 'Aryan (Host)');
  assert.ok(typeof afterHostOnCsk2.confirmedLineups.CSK?.overallScore === 'number');

  // Host confirms MI, then edits & re-saves MI again
  const miXi1 = miRoster.slice(0, 11).map((p) => p.id);
  const miXi2 = [...miXi1].reverse();
  const afterMi1 = manager.confirmPlayingXI(
    created.roomCode,
    hostId,
    {
      franchiseId: 'MI',
      xiIds: miXi1,
      impactBatSecondId: null,
      impactBowlSecondId: null,
    },
    5000
  );
  assert.equal(afterMi1.confirmedLineups.MI?.confirmedByName, 'Aryan');

  const afterMi2 = manager.confirmPlayingXI(
    created.roomCode,
    hostId,
    {
      franchiseId: 'MI',
      xiIds: miXi2,
      impactBatSecondId: null,
      impactBowlSecondId: null,
    },
    6000
  );
  assert.deepEqual(afterMi2.confirmedLineups.MI?.xiIds, miXi2);
  assert.equal(afterMi2.confirmedLineups.MI?.confirmedByName, 'Aryan (Host)');
  assert.match(afterMi2.feed[0]?.message ?? '', /Aryan \(Host\) updated MI's Best XI \+ Impact/i);
});

test('Host can customize final Best Playing XI for offline/departed/resumed human players while never-played CPU teams stay locked', () => {
  const manager = new RoomManager({ seedPublicRooms: false });
  const { clientId: hostId, snapshot: created } = manager.createRoom({
    hostName: 'Aryan',
    mode: 'mini_2027',
    visibility: 'private',
    franchiseId: 'MI',
  });
  const { clientId: raghavId } = manager.joinRoom({
    roomCode: created.roomCode,
    name: 'Raghav',
    franchiseId: 'RCB',
  });
  const { clientId: karanId } = manager.joinRoom({
    roomCode: created.roomCode,
    name: 'Karan',
    franchiseId: 'CSK',
  });

  manager.startAuction(created.roomCode, hostId, 1000);

  // Karan plays mid-auction then leaves BEFORE auction ends
  manager.leaveRoom(created.roomCode, karanId, 1500);

  const completed = manager.endAuction(created.roomCode, hostId, 2000);

  // CSK was played by Karan -> NOT CPU auto-confirmed
  assert.equal(completed.franchises.CSK.hadHumanOwner, true);
  assert.equal(completed.franchises.CSK.lastHumanOwnerName, 'Karan');
  assert.equal(completed.confirmedLineups.CSK, undefined);

  // GT was never played by a human -> CPU auto-confirmed and locked
  assert.equal(completed.confirmedLineups.GT?.isCpuAuto, true);
  const gtRoster = completed.franchises.GT.retainedPlayers;
  assert.throws(
    () =>
      manager.confirmPlayingXI(created.roomCode, hostId, {
        franchiseId: 'GT',
        xiIds: gtRoster.map((p) => p.id),
        impactBatSecondId: null,
        impactBowlSecondId: null,
      }),
    /Only this franchise owner or the host/i
  );

  // Raghav confirms RCB, then leaves / goes offline completely
  const rcbRoster = completed.franchises.RCB.retainedPlayers;
  const rcbXi1 = rcbRoster.slice(0, Math.min(11, rcbRoster.length)).map((p) => p.id);
  const afterRaghavConfirm = manager.confirmPlayingXI(
    created.roomCode,
    raghavId,
    {
      franchiseId: 'RCB',
      xiIds: rcbXi1,
      impactBatSecondId: null,
      impactBowlSecondId: null,
    },
    2500
  );
  assert.equal(afterRaghavConfirm.confirmedLineups.RCB?.confirmedByName, 'Raghav');
  assert.equal(afterRaghavConfirm.confirmedLineups.RCB?.isCpuAuto, false);

  manager.leaveRoom(created.roomCode, raghavId, 3000);

  // Even though Raghav is now offline (ownerClientId === null, isCpu === true), host CAN edit RCB
  const rcbXi2 = [...rcbXi1].reverse();
  const afterHostOnOfflineRcb = manager.confirmPlayingXI(
    created.roomCode,
    hostId,
    {
      franchiseId: 'RCB',
      xiIds: rcbXi2,
      impactBatSecondId: null,
      impactBowlSecondId: null,
    },
    3500
  );
  assert.deepEqual(afterHostOnOfflineRcb.confirmedLineups.RCB?.xiIds, rcbXi2);
  assert.equal(afterHostOnOfflineRcb.confirmedLineups.RCB?.confirmedByName, 'Aryan (Host)');
  assert.equal(afterHostOnOfflineRcb.confirmedLineups.RCB?.isCpuAuto, false);

  // Host CAN also customize & confirm Karan's departed CSK squad
  const cskRoster = completed.franchises.CSK.retainedPlayers;
  const cskXi = cskRoster.slice(0, Math.min(11, cskRoster.length)).map((p) => p.id);
  const afterHostOnOfflineCsk = manager.confirmPlayingXI(
    created.roomCode,
    hostId,
    {
      franchiseId: 'CSK',
      xiIds: cskXi,
      impactBatSecondId: null,
      impactBowlSecondId: null,
    },
    4000
  );
  assert.deepEqual(afterHostOnOfflineCsk.confirmedLineups.CSK?.xiIds, cskXi);
  assert.equal(afterHostOnOfflineCsk.confirmedLineups.CSK?.confirmedByName, 'Aryan (Host)');

  // Export & resume saved COMPLETED session: host STILL can edit offline Raghav's RCB & Karan's CSK
  const exported = manager.exportRoomSession(created.roomCode, hostId, 4500);
  const { clientId: resumedHostId, snapshot: resumed } = manager.resumeSavedSession({
    hostName: 'Aryan',
    franchiseId: 'MI',
    session: exported,
  });
  assert.equal(resumed.franchises.RCB.hadHumanOwner, true);
  assert.equal(resumed.franchises.RCB.lastHumanOwnerName, 'Raghav');
  assert.equal(resumed.franchises.CSK.hadHumanOwner, true);
  assert.equal(resumed.franchises.CSK.lastHumanOwnerName, 'Karan');

  const afterResumeEdit = manager.confirmPlayingXI(
    resumed.roomCode,
    resumedHostId,
    {
      franchiseId: 'RCB',
      xiIds: rcbXi1,
      impactBatSecondId: null,
      impactBowlSecondId: null,
    },
    5000
  );
  assert.deepEqual(afterResumeEdit.confirmedLineups.RCB?.xiIds, rcbXi1);
  assert.equal(afterResumeEdit.confirmedLineups.RCB?.confirmedByName, 'Aryan (Host)');

  // Never-played CPU team GT stays locked even after resume
  assert.throws(
    () =>
      manager.confirmPlayingXI(resumed.roomCode, resumedHostId, {
        franchiseId: 'GT',
        xiIds: gtRoster.map((p) => p.id),
        impactBatSecondId: null,
        impactBowlSecondId: null,
      }),
    /Only this franchise owner or the host/i
  );
});

test('reclaimByLink restores exact seat after accidental kick and preserves COMPLETED rooms for 24h', () => {
  const manager = new RoomManager({ seedPublicRooms: false });
  const { clientId: hostId, snapshot: created } = manager.createRoom({
    hostName: 'Aryan',
    mode: 'mini_2027',
    visibility: 'public',
    franchiseId: 'MI',
  });
  const { clientId: rohitId } = manager.joinRoom({
    roomCode: created.roomCode,
    name: 'Rohit',
    franchiseId: 'CSK',
  });

  manager.startAuction(created.roomCode, hostId, 1000);

  // Host kicks Rohit by mistake mid-auction
  manager.kickParticipant(created.roomCode, hostId, rohitId, 2000);
  const afterKick = manager.getSnapshot(created.roomCode)!;
  assert.equal(afterKick.participants.some((p) => p.clientId === rohitId), false);
  assert.equal(afterKick.franchises.CSK.ownerClientId, null);

  // Rohit clicks the same room link -> immediately gets exact CSK seat & clientId back
  const reclaimedMid = manager.reclaimByLink(
    created.roomCode,
    {
      clientId: rohitId,
      name: 'Rohit',
      franchiseId: 'CSK',
    },
    3000
  );
  assert.ok(reclaimedMid);
  assert.equal(reclaimedMid.clientId, rohitId);
  assert.equal(reclaimedMid.snapshot.franchises.CSK.ownerClientId, rohitId);
  assert.equal(reclaimedMid.snapshot.franchises.CSK.isCpu, false);

  // Even after timeout release & manual join by name, Rohit still restores CSK directly
  manager.disconnectClient(created.roomCode, rohitId, 4000);
  manager.cleanupIdleRooms(130_000);
  const joinedByName = manager.joinRoom({
    roomCode: created.roomCode,
    name: 'Rohit',
    franchiseId: 'RCB', // even if UI suggested another team
  });
  assert.equal(joinedByName.clientId, rohitId);
  assert.equal(joinedByName.snapshot.franchises.CSK.ownerClientId, rohitId);

  // Auction ends, both players confirm/leave the COMPLETED room
  const completed = manager.endAuction(created.roomCode, hostId, 140_000);
  const cskRoster = completed.franchises.CSK.retainedPlayers;
  manager.confirmPlayingXI(
    created.roomCode,
    rohitId,
    {
      franchiseId: 'CSK',
      xiIds: cskRoster.slice(0, Math.min(11, cskRoster.length)).map((p) => p.id),
      impactBatSecondId: null,
      impactBowlSecondId: null,
    },
    145_000
  );
  manager.leaveRoom(created.roomCode, rohitId, 150_000);
  manager.leaveRoom(created.roomCode, hostId, 155_000);

  // Empty COMPLETED room is hidden from Public Rooms, yet retained on server for 24h
  assert.equal(manager.getPublicRooms().length, 0);
  assert.equal(manager.getSnapshot(created.roomCode)?.phase, 'COMPLETED');

  // Later, Rohit opens the same room link -> lands directly on COMPLETED results with CSK + confirmed lineup intact
  const reclaimedCompleted = manager.reclaimByLink(
    created.roomCode,
    {
      clientId: rohitId,
      name: 'Rohit',
      franchiseId: 'CSK',
    },
    200_000
  );
  assert.ok(reclaimedCompleted);
  assert.equal(reclaimedCompleted.snapshot.phase, 'COMPLETED');
  assert.equal(reclaimedCompleted.snapshot.franchises.CSK.ownerClientId, rohitId);
  assert.equal(reclaimedCompleted.snapshot.confirmedLineups.CSK?.confirmedByName, 'Rohit');

  // Host also comes back -> regains MI + host status
  manager.leaveRoom(created.roomCode, rohitId, 205_000);
  const hostReclaimed = manager.reclaimByLink(
    created.roomCode,
    {
      clientId: hostId,
      name: 'Aryan',
      franchiseId: 'MI',
    },
    210_000
  );
  assert.ok(hostReclaimed);
  assert.equal(hostReclaimed.snapshot.hostClientId, hostId);
  assert.equal(hostReclaimed.snapshot.franchises.MI.ownerClientId, hostId);

  // After 24h idle with 0 participants, COMPLETED room is cleaned up
  manager.leaveRoom(created.roomCode, hostId, 215_000);
  manager.cleanupIdleRooms(215_000 + 24 * 60 * 60 * 1000 + 1000);
  assert.equal(manager.getSnapshot(created.roomCode), null);
});

