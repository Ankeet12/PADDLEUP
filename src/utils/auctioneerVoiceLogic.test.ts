import test from 'node:test';
import assert from 'node:assert/strict';
import type { AuctionPlayer } from '../shared/types';
import {
  buildAcceleratedLine,
  buildBidCallLine,
  buildCountdownLine,
  buildHammerLine,
  buildIntroLine,
  buildPlayerRevealLine,
  buildRtmLine,
  checkBidMilestone,
  formatCrForSpeech,
  getSpatialCueForTableX,
  getSpatialPhrase,
  shouldInterruptCurrent,
} from './auctioneerVoiceLogic';

const samplePlayer: AuctionPlayer = {
  id: 'p1',
  name: 'Jasprit Bumrah',
  country: 'India',
  isOverseas: false,
  role: 'BOWL',
  battingStyle: 'RHB',
  bowlingStyle: 'Right-arm fast',
  basePriceCr: 2,
  setNumber: 1,
  setName: 'Marquee Set',
  age: 32,
  iplCaps: 147,
  statsSummary: '184 IPL wkts · Econ 7.26',
};

test('formatCrForSpeech produces natural Indian cricket auction phrasing', () => {
  assert.equal(formatCrForSpeech(0.5), 'Fifty Lakh');
  assert.equal(formatCrForSpeech(0.75), 'Seventy-Five Lakh');
  assert.equal(formatCrForSpeech(2), 'Two Crore');
  assert.equal(formatCrForSpeech(10.25), 'Ten Crore Twenty-Five Lakh');
  assert.equal(formatCrForSpeech(15.5), 'Fifteen Crore Fifty Lakh');
});

test('getSpatialCueForTableX reflects auctioneer facing perspective toward audience', () => {
  // Auctioneer faces +Z: positive X is auctioneer's LEFT, negative X is RIGHT
  assert.equal(getSpatialCueForTableX(4.2), 'left');
  assert.equal(getSpatialCueForTableX(-4.2), 'right');
  assert.equal(getSpatialCueForTableX(0.3), 'center');
  assert.equal(getSpatialPhrase(4.2), 'On my left,');
  assert.equal(getSpatialPhrase(-4.2), 'On my right,');
  assert.equal(getSpatialPhrase(0), 'Across the room,');
});

test('shouldInterruptCurrent lets fresh bids interrupt countdown lines and hammer interrupt everything', () => {
  assert.equal(shouldInterruptCurrent('countdown', 'bid'), true);
  assert.equal(shouldInterruptCurrent('bid', 'countdown'), false);
  assert.equal(shouldInterruptCurrent('milestone', 'hammer'), true);
  assert.equal(shouldInterruptCurrent('hammer', 'bid'), false);
  assert.equal(shouldInterruptCurrent('bid', 'bid', true), true);
});

test('checkBidMilestone detects 5 Cr, 10 Cr, 15 Cr, and 20 Cr crossings cleanly', () => {
  assert.equal(checkBidMilestone(4.5, 4.75), null);
  assert.match(checkBidMilestone(4.75, 5.0)!.text, /Five Crore/i);
  assert.match(checkBidMilestone(9.75, 10.0)!.text, /Ten Crore/i);
  assert.match(checkBidMilestone(14.75, 15.0)!.text, /fifteen Crore/i);
  assert.match(checkBidMilestone(19.75, 20.0)!.text, /Twenty Crore/i);
  assert.equal(checkBidMilestone(10.0, 10.25), null);
});

test('modular voice line builders cover intro, reveal, active bid, countdown, hammer, and RTM', () => {
  assert.match(buildIntroLine().text, /Welcome to the mega auction/i);
  assert.match(buildAcceleratedLine().text, /accelerated auction/i);

  const reveal = buildPlayerRevealLine(samplePlayer, 0);
  assert.match(reveal.text, /Next out of the bag/i);
  assert.match(reveal.text, /Jasprit Bumrah/);
  assert.match(reveal.text, /Two Crore/);

  const thirdBidder = buildBidCallLine({
    bidderFranchiseId: 'RCB',
    bidCr: 5.25,
    nextBidCr: 5.5,
    myFranchiseId: 'MI',
    wasJustOutbidByThis: false,
    isNewThirdBidder: true,
    bidCountForPlayer: 4,
  });
  assert.match(thirdBidder.text, /New bidder enters the fray/i);

  const outbid = buildBidCallLine({
    bidderFranchiseId: 'CSK',
    bidCr: 6.0,
    nextBidCr: 6.25,
    myFranchiseId: 'MI',
    wasJustOutbidByThis: true,
    isNewThirdBidder: false,
    bidCountForPlayer: 6,
  });
  assert.match(outbid.text, /Against you, Chennai Super Kings/i);

  assert.match(buildCountdownLine(5, 0).text, /Any advance/i);
  assert.match(buildCountdownLine(3).text, /Fair warning/i);
  assert.match(buildCountdownLine(1).text, /Going once/i);

  const sold = buildHammerLine({
    playerId: 'p1',
    playerName: 'Jasprit Bumrah',
    status: 'SOLD',
    franchiseId: 'MI',
    priceCr: 15.25,
    rtmUsed: false,
  });
  assert.match(sold.text, /Sold! To Mumbai Indians for Fifteen Crore Twenty-Five Lakh/i);

  const rtmSold = buildHammerLine({
    playerId: 'p1',
    playerName: 'Jasprit Bumrah',
    status: 'SOLD',
    franchiseId: 'MI',
    priceCr: 16,
    rtmUsed: true,
  });
  assert.match(rtmSold.text, /Right to Match exercised/i);

  const unsold = buildHammerLine({
    playerId: 'p1',
    playerName: 'Jasprit Bumrah',
    status: 'UNSOLD',
    franchiseId: null,
    priceCr: null,
  });
  assert.match(unsold.text, /Unsold/i);

  assert.match(
    buildRtmLine({
      playerId: 'p1',
      playerName: 'Jasprit Bumrah',
      formerFranchiseId: 'MI',
      highestBidderFranchiseId: 'CSK',
      originalBidCr: 12,
      currentBidCr: 12,
      step: 'ASK_RTM',
      usedRtm: false,
    }).text,
    /Right to Match/i
  );
});
