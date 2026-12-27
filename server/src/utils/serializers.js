'use strict';
/**
 * Everything that leaves the server as JSON is shaped here.
 * If the real challenge document expects a different response shape,
 * this is the only file (plus sockets/messages.js) you need to edit.
 */

function plain(doc) {
  return doc && typeof doc.toObject === 'function' ? doc.toObject() : doc;
}

function publicBall(doc) {
  const { _id, __v, engine, ...rest } = plain(doc);
  return rest;
}

function publicUser(doc) {
  const u = plain(doc);
  return { id: String(u._id), name: u.name, email: u.email, role: u.role };
}

function publicMessage(doc) {
  const m = plain(doc);
  return {
    id: String(m._id),
    matchId: m.matchId,
    userId: String(m.userId),
    name: m.userName,
    text: m.text,
    createdAt: m.createdAt,
  };
}

function publicPrediction(doc) {
  const p = plain(doc);
  return {
    id: String(p._id),
    matchId: p.matchId,
    cycle: p.cycle,
    innings: p.innings,
    over: p.over,
    bucket: p.bucket,
    status: p.status,
    points: p.points,
    actualRuns: p.actualRuns,
    actualBucket: p.actualBucket,
    createdAt: p.createdAt,
  };
}

/** Match as the API shows it. `display` is the live in-memory state from the engine (may be undefined). */
function publicMatch(doc, display) {
  const m = plain(doc);
  const d = display || {
    lastSeq: m.lastSeq,
    cycle: m.cycle,
    innings: m.innings,
    battingTeam: m.battingTeam,
    score: m.score,
    lastResult: m.lastResult,
  };
  return {
    id: m.matchId,
    title: d.title || m.title,
    status: m.status,
    maxOvers: m.maxOvers,
    queue: d.queue || [],
    teams: (d.teams || m.teams).map((t) => ({ name: t.name, shortName: t.shortName, players: t.players })),
    cycle: d.cycle,
    innings: d.innings,
    battingTeam: (d.teams || m.teams)[d.battingTeam]?.name ?? null,
    score: d.score,
    lastSeq: d.lastSeq,
    lastResult: d.lastResult,
  };
}

module.exports = { publicBall, publicUser, publicMessage, publicPrediction, publicMatch };