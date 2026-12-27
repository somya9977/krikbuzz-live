'use strict';
// Shared by the raw /ws endpoint and the Socket.IO endpoint: validate ?matchId=&since=
const registry = require('../services/engineRegistry');

const MATCH_ID_RE = /^[A-Za-z0-9_-]{1,40}$/;

function parseConnectParams({ matchId, since }) {
  if (typeof matchId !== 'string' || !MATCH_ID_RE.test(matchId)) {
    return { ok: false, code: 'INVALID_MATCH_ID', message: 'Query parameter matchId is required' };
  }
  if (!registry.has(matchId)) {
    return { ok: false, code: 'MATCH_NOT_FOUND', message: `Match "${matchId}" does not exist` };
  }
  let sinceNum = null; // null => live only
  if (since !== undefined && since !== null && since !== '') {
    if (!/^\d{1,15}$/.test(String(since))) {
      return { ok: false, code: 'INVALID_SINCE', message: 'since must be a non-negative whole number' };
    }
    sinceNum = Number(since);
  }
  return { ok: true, matchId, since: sinceNum };
}

module.exports = { parseConnectParams };
