'use strict';
const { EventEmitter } = require('node:events');

/**
 * A tiny in-process publish/subscribe channel.
 * The match engine says "a ball happened"; sockets, predictions and AI commentary
 * each listen on their own. The engine knows nothing about any of them.
 */
const bus = new EventEmitter();
bus.setMaxListeners(50);

const EVENTS = Object.freeze({
  BALL: 'ball', // (matchId, publicBall)
  COMMENTARY: 'commentary', // (matchId, { ballSeq, commentary, source })
  CHAT: 'chat', // (matchId, message)
  LEADERBOARD: 'leaderboard', // (matchId, leaderboardArray)
});

module.exports = { bus, EVENTS };
