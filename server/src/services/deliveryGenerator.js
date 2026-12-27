'use strict';
/**
 * Decides WHAT happens on the next ball of the demo match (random but realistic).
 * It only produces an input for scoringService.applyDelivery; the scoring rules live there.
 * Pass a seeded rng in tests to get the same match every time.
 */
const { pickWeighted } = require('../utils/rng');

const BAT_RUNS = [[0, 32], [1, 30], [2, 10], [3, 2], [4, 14], [6, 8]];
const RUNOUT_RUNS = [[0, 50], [1, 35], [2, 15]];
const WICKET_KINDS = [['bowled', 25], ['caught', 45], ['lbw', 12], ['runout', 10], ['stumped', 8]];

function generateDelivery(state, rng) {
  const roll = rng();
  let extraType = 'none';
  if (roll < 0.04) extraType = 'wide';
  else if (roll < 0.06) extraType = 'noball';
  else if (roll < 0.075) extraType = 'bye';
  else if (roll < 0.1) extraType = 'legbye';

  const delivery = { extraType, runsBat: 0, extraRuns: 0, wicket: null };

  // Wicket? Rarer on free hits and extras. Only a run out is possible on those.
  const baseChance = extraType === 'none' ? 0.055 : 0.02;
  const chance = state.freeHit ? 0.02 : baseChance;
  if (rng() < chance) {
    const runOutOnly = state.freeHit || ['noball', 'bye', 'legbye'].includes(extraType);
    let kind;
    if (runOutOnly) kind = 'runout';
    else if (extraType === 'wide') kind = rng() < 0.5 ? 'stumped' : 'runout';
    else kind = pickWeighted(rng, WICKET_KINDS);
    delivery.wicket = { kind, playerOut: kind === 'runout' && rng() < 0.4 ? 'nonStriker' : 'striker' };
  }

  switch (extraType) {
    case 'none':
    case 'noball':
      if (!delivery.wicket) delivery.runsBat = pickWeighted(rng, BAT_RUNS);
      else if (delivery.wicket.kind === 'runout') delivery.runsBat = pickWeighted(rng, RUNOUT_RUNS);
      break;
    case 'wide':
      delivery.extraRuns = pickWeighted(rng, [[0, 92], [1, 3], [4, 5]]);
      break;
    case 'bye':
    case 'legbye':
      delivery.extraRuns = pickWeighted(rng, [[1, 70], [2, 20], [4, 10]]);
      break;
    default:
      break;
  }
  return delivery;
}

module.exports = { generateDelivery };
