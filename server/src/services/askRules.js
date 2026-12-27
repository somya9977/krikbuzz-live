'use strict';
/**
 * PURE rule-based answers. Used when Gemini is unavailable or its answer fails the safety check.
 * It only answers what it can read straight out of `facts`; anything else is refused.
 */
const REFUSAL =
  "I can only answer from this match's recorded data (score, overs, wickets, batters, bowlers, extras, recent balls), and I don't have data to answer that.";

const OUT_OF_SCOPE = [
  'yesterday', 'tomorrow', 'last year', 'last match', 'previous match', 'ipl', 'world cup', 'weather', 'forecast',
  'will win', 'going to win', 'who wins', 'predict', 'probability', 'chance', 'odds', 'ticket', 'stock', 'news',
  'career', 'record', 'average', 'salary', 'age of', 'born',
];

const plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;

function currentInnings(facts) {
  return facts.innings.find((i) => i.innings === facts.now.innings) || facts.innings[facts.innings.length - 1] || null;
}

function findPlayer(q, facts) {
  const all = facts.squads.flatMap((t) => t.players);
  const full = all.find((p) => q.includes(p.toLowerCase()));
  if (full) return full;
  const hits = all.filter((p) => p.toLowerCase().split(' ').some((part) => part.length >= 4 && new RegExp(`\\b${part.toLowerCase()}\\b`).test(q)));
  return hits.length === 1 ? hits[0] : null;
}

function playerAnswer(player, q, facts) {
  const lines = [];
  for (const inn of facts.innings) {
    const bat = inn.batters.find((b) => b.name === player);
    if (bat && (bat.balls > 0 || bat.out)) {
      lines.push(`${player} has ${bat.runs} off ${bat.balls} balls in innings ${inn.innings}${bat.out ? ` (out, ${bat.out})` : ' (not out)'}.`);
    }
    const bowl = inn.bowlers.find((b) => b.name === player);
    if (bowl) lines.push(`${player} bowled ${bowl.overs} overs, conceded ${bowl.runsConceded} and took ${plural(bowl.wickets, 'wicket')} in innings ${inn.innings}.`);
  }
  return lines.length ? lines.join(' ') : `${player} has not batted or bowled yet in this match.`;
}

/** @returns { answerable: boolean, answer: string } */
function answerFromRules(question, facts) {
  const q = question.toLowerCase();
  if (facts.ballsRecorded === 0) return { answerable: false, answer: 'No balls have been bowled yet, so there is no data to answer from.' };
  if (OUT_OF_SCOPE.some((w) => q.includes(w))) return { answerable: false, answer: REFUSAL };

  // A capitalised name we do not know (e.g. a real-world player) => never answer with unrelated numbers.
  const known = new Set(
    [...facts.squads.flatMap((t) => [t.team, ...t.players]), facts.match].join(' ').toLowerCase().split(/[^a-z]+/).filter(Boolean)
  );
  const unknownNames = (question.match(/(?<!^)(?<![.?!]\s)\b[A-Z][a-z]{2,}\b/g) || []).filter((w) => !known.has(w.toLowerCase()));
  if (unknownNames.length) return { answerable: false, answer: REFUSAL };

  const now = facts.now;
  const inn = currentInnings(facts);
  const player = findPlayer(q, facts);
  if (player) return { answerable: true, answer: playerAnswer(player, q, facts) };

  if (/who won|winner|result/.test(q)) {
    return facts.lastResult
      ? { answerable: true, answer: `The last completed match: ${facts.lastResult}.` }
      : { answerable: true, answer: 'This match has not finished yet.' };
  }
  if (/run ?rate|\brr\b|\bcrr\b/.test(q) && !/required|need/.test(q)) {
    return { answerable: true, answer: `The run rate is ${now.runRate} for ${now.battingTeam}.` };
  }
  if (/required|\brrr\b|need|target|chase|equation|to win/.test(q)) {
    if (now.target === null) return { answerable: true, answer: `It is the first innings, so there is no target yet. ${now.battingTeam} are ${now.score} after ${now.overs} overs.` };
    return {
      answerable: true,
      answer: `${now.battingTeam} need ${plural(now.runsNeeded, 'run')} from ${plural(now.ballsRemaining, 'ball')} (target ${now.target}, required rate ${now.requiredRate ?? 'n/a'}).`,
    };
  }
  if (/last ball|previous ball|latest ball|last delivery|just happened/.test(q)) {
    const b = facts.lastBalls[facts.lastBalls.length - 1];
    const what = b.wicket ? `WICKET (${b.wicket})` : b.extra ? `${plural(b.runs, 'run')} (${b.extra})` : plural(b.runs, 'run');
    return { answerable: true, answer: `Ball ${b.ball}: ${b.bowler} to ${b.batter}, ${what}.` };
  }
  if (/top scor|highest scor|most runs|best bat/.test(q) && inn) {
    const top = [...inn.batters].sort((a, b) => b.runs - a.runs)[0];
    return { answerable: true, answer: `${top.name} leads ${inn.battingTeam}'s innings with ${top.runs} off ${top.balls} balls.` };
  }
  if (/most wickets|best bowl|leading wicket/.test(q) && inn) {
    const top = [...inn.bowlers].sort((a, b) => b.wickets - a.wickets || a.economy - b.economy)[0];
    return { answerable: true, answer: `${top.name} has ${plural(top.wickets, 'wicket')} (${top.runsConceded} runs in ${top.overs} overs).` };
  }
  if (/\bsix|\bsixes/.test(q) && inn) return { answerable: true, answer: `${plural(inn.sixes, 'six')} so far in innings ${inn.innings}.` };
  if (/four|boundar/.test(q) && inn) return { answerable: true, answer: `${plural(inn.fours, 'four')} so far in innings ${inn.innings}.` };
  if (/extra|wide|no.?ball|bye/.test(q) && inn) {
    const e = inn.extras;
    return { answerable: true, answer: `Extras in innings ${inn.innings}: ${e.total} (${e.wides} wides, ${e.noBalls} no-balls, ${e.byes} byes, ${e.legByes} leg byes).` };
  }
  if (/fall of wicket|who is out|dismiss|got out/.test(q) && inn) {
    return {
      answerable: true,
      answer: inn.fallOfWickets.length
        ? inn.fallOfWickets.map((f) => `${f.score} ${f.batter} (${f.how})`).join('; ')
        : 'No wickets have fallen yet in this innings.',
    };
  }
  if (/wicket/.test(q)) return { answerable: true, answer: `${now.battingTeam} have lost ${plural(Number(now.score.split('/')[1]), 'wicket')}.` };
  if (/\bover/.test(q) && !/score/.test(q)) return { answerable: true, answer: `${now.overs} overs bowled in innings ${now.innings} (${facts.oversPerInnings} overs per innings).` };
  if (/who.*bowl/.test(q)) {
    const b = facts.lastBalls[facts.lastBalls.length - 1];
    return { answerable: true, answer: `${b.bowler} bowled the last ball.` };
  }
  if (/who.*bat|on strike/.test(q)) {
    const b = facts.lastBalls[facts.lastBalls.length - 1];
    return { answerable: true, answer: `${now.battingTeam} are batting; ${b.batter} faced the last ball.` };
  }
  if (/score|runs|how many/.test(q)) {
    return { answerable: true, answer: `${now.battingTeam} are ${now.score} after ${now.overs} overs (run rate ${now.runRate}), innings ${now.innings}.` };
  }
  return { answerable: false, answer: REFUSAL };
}

module.exports = { answerFromRules, REFUSAL };
