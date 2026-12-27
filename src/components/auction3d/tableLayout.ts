import { FRANCHISES } from '../../shared/franchises';
import type { FranchiseId, RoomSnapshot } from '../../shared/types';

export interface TableTransformSlot {
  x: number;
  z: number;
  rotY: number;
}

const AUCTIONEER_X = 0;
const AUCTIONEER_Z = -6.85;

function facingAuctioneer(x: number, z: number): TableTransformSlot {
  return {
    x,
    z,
    rotY: Math.atan2(AUCTIONEER_X - x, AUCTIONEER_Z - z),
  };
}

/**
 * Computes which franchise tables should be physically set up in the 3D ballroom.
 * Only joined/seated teams (human owners, enabled CPU rivals, or teams with active bids/buys)
 * appear in the room so a 2-team duel shows exactly 2 dramatic tables.
 */
export function getActiveFranchiseIds(room: RoomSnapshot): FranchiseId[] {
  return FRANCHISES.map((f) => f.id).filter((fid) => {
    const fState = room.franchises[fid];
    if (!fState) return false;
    if (fState.ownerClientId) return true;
    if (fState.isCpu) return true;
    if (fState.boughtPlayers.length > 0) return true;
    if (room.highestBidderFranchiseId === fid) return true;
    if (
      room.phase === 'RTM_DECISION' &&
      room.rtmState &&
      (room.rtmState.formerFranchiseId === fid ||
        room.rtmState.highestBidderFranchiseId === fid)
    ) {
      return true;
    }
    if (room.phase === 'HAMMER_RESULT' && room.lastHammerResult?.franchiseId === fid) {
      return true;
    }
    return false;
  });
}

/**
 * Returns symmetric horseshoe table coordinates (facing the auctioneer podium)
 * tailored specifically to the number of seated teams (1..10).
 */
export function computeTableSlotsForCount(count: number): TableTransformSlot[] {
  const n = Math.max(0, Math.min(10, count));
  if (n === 0) return [];

  if (n === 1) {
    return [facingAuctioneer(0, 1.4)];
  }
  if (n === 2) {
    // Head-to-head showdown flanking the golden center aisle
    return [facingAuctioneer(-3.35, 1.3), facingAuctioneer(3.35, 1.3)];
  }
  if (n === 3) {
    // Classic VIP trio arc
    return [
      facingAuctioneer(-4.85, 0.7),
      facingAuctioneer(0, 2.45),
      facingAuctioneer(4.85, 0.7),
    ];
  }
  if (n === 4) {
    // Clean symmetrical 4-team semi-circle
    return [
      facingAuctioneer(-6.2, -0.3),
      facingAuctioneer(-2.9, 2.4),
      facingAuctioneer(2.9, 2.4),
      facingAuctioneer(6.2, -0.3),
    ];
  }
  if (n === 5) {
    // 5-team tight championship crescent
    return [
      facingAuctioneer(-6.9, -0.7),
      facingAuctioneer(-4.0, 2.0),
      facingAuctioneer(0, 3.6),
      facingAuctioneer(4.0, 2.0),
      facingAuctioneer(6.9, -0.7),
    ];
  }
  if (n === 6) {
    // Balanced 2-row compact arena (2 inner flanking + 4 wider outer)
    return [
      facingAuctioneer(-6.3, -0.6),
      facingAuctioneer(6.3, -0.6),
      facingAuctioneer(-7.3, 3.8),
      facingAuctioneer(-2.6, 5.4),
      facingAuctioneer(2.6, 5.4),
      facingAuctioneer(7.3, 3.8),
    ];
  }
  if (n === 7) {
    return [
      facingAuctioneer(-6.6, -0.7),
      facingAuctioneer(-3.6, 2.1),
      facingAuctioneer(3.6, 2.1),
      facingAuctioneer(6.6, -0.7),
      facingAuctioneer(-6.4, 6.0),
      facingAuctioneer(0, 7.6),
      facingAuctioneer(6.4, 6.0),
    ];
  }
  if (n === 8) {
    return [
      facingAuctioneer(-6.6, -0.7),
      facingAuctioneer(-3.6, 2.1),
      facingAuctioneer(3.6, 2.1),
      facingAuctioneer(6.6, -0.7),
      facingAuctioneer(-8.6, 4.3),
      facingAuctioneer(-3.0, 7.3),
      facingAuctioneer(3.0, 7.3),
      facingAuctioneer(8.6, 4.3),
    ];
  }
  if (n === 9) {
    return [
      facingAuctioneer(-6.7, -0.7),
      facingAuctioneer(-3.7, 2.1),
      facingAuctioneer(3.7, 2.1),
      facingAuctioneer(6.7, -0.7),
      facingAuctioneer(-9.4, 3.4),
      facingAuctioneer(-5.2, 6.6),
      facingAuctioneer(0, 8.2),
      facingAuctioneer(5.2, 6.6),
      facingAuctioneer(9.4, 3.4),
    ];
  }
  // Full 10-team grand IPL horseshoe
  return [
    facingAuctioneer(-6.7, -0.7),
    facingAuctioneer(-3.7, 2.1),
    facingAuctioneer(3.7, 2.1),
    facingAuctioneer(6.7, -0.7),
    facingAuctioneer(-9.5, 3.2),
    facingAuctioneer(-6.6, 6.1),
    facingAuctioneer(-2.7, 8.1),
    facingAuctioneer(2.7, 8.1),
    facingAuctioneer(6.6, 6.1),
    facingAuctioneer(9.5, 3.2),
  ];
}

/**
 * Returns an ideal broadcast camera distance & height tuned to the active team count
 * so a 2-team duel looks dramatic and intimate while 10 teams fit comfortably wide.
 */
export function getBroadcastCameraForCount(count: number): {
  pos: [number, number, number];
  target: [number, number, number];
} {
  if (count <= 2) {
    return { pos: [0, 4.2, 11.4], target: [0, 1.9, -3.5] };
  }
  if (count <= 4) {
    return { pos: [0, 4.75, 12.9], target: [0, 1.95, -3.4] };
  }
  if (count <= 6) {
    return { pos: [0, 5.2, 14.3], target: [0, 2.0, -3.3] };
  }
  return { pos: [0, 5.85, 16.5], target: [0, 2.0, -3.3] };
}
