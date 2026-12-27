'use strict';
/**
 * Instant, offline one-line commentary. Every ball gets one of these the moment it is created,
 * so commentary never depends on the AI being fast, available or within quota.
 * The AI (commentaryService) later replaces it with a richer line when it can.
 */
const RUN_LINES = {
  0: ['dot ball, no run', 'defended solidly, no run', 'beaten outside off, no run', 'good length, left alone'],
  1: ['pushed away for a single', 'nudged into the gap for one', 'works it around for a quick single'],
  2: ['placed in the gap, they come back for two', 'good running, two runs'],
  3: ['great running, three runs', 'finds the gap, three runs taken'],
  4: ['FOUR! Cracked to the fence', 'FOUR! Pierces the gap, races away', 'FOUR! Timed to perfection'],
  5: ['five runs taken'],
  6: ['SIX! Launched over the rope', 'SIX! Cleared with ease, huge hit', 'SIX! Into the stands'],
  7: ['seven runs taken'],
};

function pick(list, seq) {
  return list[Math.abs(seq) % list.length];
}

function plural(n, word) {
  return `${n} ${word}${n === 1 ? '' : 's'}`;
}

function templateCommentary(ball) {
  const label = ball.overBall;
  const who = `${ball.bowler} to ${ball.batter}`;

  if (ball.wicket) {
    const out = ball.playerOut;
    const how = {
      bowled: `BOWLED! ${out} loses the stumps`,
      caught: `CAUGHT! ${out} holes out`,
      lbw: `LBW! ${out} is trapped in front`,
      stumped: `STUMPED! ${out} is out of the crease`,
      runout: `RUN OUT! ${out} is short of the crease`,
    }[ball.wicketKind];
    const extra = ball.runsBat > 0 ? ` after ${plural(ball.runsBat, 'run')}` : '';
    return `${label} ${who}, OUT! ${how}${extra}.`;
  }

  switch (ball.extraType) {
    case 'wide':
      return `${label} ${who}, wide ball, ${plural(ball.extras, 'run')} to the total.`;
    case 'noball':
      return `${label} ${who}, NO BALL! ${plural(ball.runs, 'run')} in all, and it is a free hit next.`;
    case 'bye':
      return `${label} ${who}, ${plural(ball.extras, 'bye')} as the keeper misses it.`;
    case 'legbye':
      return `${label} ${who}, ${plural(ball.extras, 'leg bye')} off the pads.`;
    default:
      return `${label} ${who}, ${pick(RUN_LINES[ball.runsBat] || RUN_LINES[0], ball.seq)}.`;
  }
}

module.exports = { templateCommentary };
