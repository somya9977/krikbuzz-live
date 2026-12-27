'use strict';

const BALLS_PER_OVER = 6;
const BUCKETS = ['0-5', '6-10', '11+'];

// 27 legal balls -> "4.3" (4 overs and 3 balls). This is NOT a decimal number.
function formatOvers(legalBalls) {
  return `${Math.floor(legalBalls / BALLS_PER_OVER)}.${legalBalls % BALLS_PER_OVER}`;
}

function round2(n) {
  return Math.round(n * 100) / 100;
}

// Run rate = runs per over = runs * 6 / legal balls
function calcRunRate(runs, legalBalls) {
  return legalBalls === 0 ? 0 : round2((runs * BALLS_PER_OVER) / legalBalls);
}

function bucketForRuns(runs) {
  if (runs <= 5) return '0-5';
  if (runs <= 10) return '6-10';
  return '11+';
}

// Accepts "0-5", "0–5" (en dash), "11+", "11 plus"... or a plain number of runs. Returns null if invalid.
function normalizeBucket(input) {
  if (typeof input === 'number') {
    return Number.isInteger(input) && input >= 0 ? bucketForRuns(input) : null;
  }
  if (typeof input !== 'string') return null;
  const s = input.trim().toLowerCase().replace(/\s+/g, '').replace(/[–—−]/g, '-');
  if (/^0(-|to)5$/.test(s)) return '0-5';
  if (/^6(-|to)10$/.test(s)) return '6-10';
  if (/^11(\+|plus|andabove|orabove|ormore)$/.test(s)) return '11+';
  return null;
}

// Rules: exact bucket = 10 points, neighbouring bucket = 3 points, anything else = 0.
function predictionPoints(predictedBucket, actualBucket) {
  const distance = Math.abs(BUCKETS.indexOf(predictedBucket) - BUCKETS.indexOf(actualBucket));
  if (distance === 0) return 10;
  if (distance === 1) return 3;
  return 0;
}

module.exports = {
  BALLS_PER_OVER,
  BUCKETS,
  formatOvers,
  round2,
  calcRunRate,
  bucketForRuns,
  normalizeBucket,
  predictionPoints,
};
