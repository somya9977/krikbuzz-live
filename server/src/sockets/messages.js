'use strict';
/**
 * Every message the server pushes to a fan is built here (one place to change the wire format).
 *
 *   ball         the delivery itself (all ball fields at the top level, so `msg.seq`, `msg.runs`... work)
 *   commentary   an upgraded (AI) commentary line for an earlier ball:   { ballSeq, commentary, source }
 *   chat         a new chat message                                       { message }
 *   leaderboard  fresh standings after an over is settled                 { leaderboard: [...] }
 *   sync_complete replay finished, you are now live                       { lastSeq, since }
 *   sync_reset   you asked for `since` > our newest ball, we reset you    { lastSeq }
 *   error        bad connect params; the socket is closed right after
 */
module.exports = {
  ball: (ball) => ({ type: 'ball', ...ball }),
  commentary: (payload) => ({ type: 'commentary', ...payload }),
  chat: (message) => ({ type: 'chat', message }),
  leaderboard: (leaderboard) => ({ type: 'leaderboard', leaderboard }),
  syncComplete: (lastSeq, since) => ({ type: 'sync_complete', lastSeq, since }),
  syncReset: (lastSeq) => ({ type: 'sync_reset', lastSeq }),
  error: (code, message) => ({ type: 'error', code, message }),
  pong: () => ({ type: 'pong', serverTime: new Date().toISOString() }),
};
