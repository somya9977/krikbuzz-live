'use strict';
const { ChatMessage } = require('../models');
const ApiError = require('../utils/ApiError');
const { bus, EVENTS } = require('../utils/eventBus');
const { publicMessage } = require('../utils/serializers');
const { requireEngine } = require('./matchService');
const { moderate } = require('./moderationService');

/** moderate -> save -> broadcast. An abusive message is rejected with HTTP 422 and never stored or shown. */
async function postMessage({ user, matchId, text }) {
  requireEngine(matchId);
  const verdict = await moderate(text);
  if (!verdict.allowed) {
    throw ApiError.unprocessable('MESSAGE_REJECTED', 'Your message was blocked by moderation. Please keep the chat friendly.');
  }
  const doc = await ChatMessage.create({ matchId, userId: user.id, userName: user.name, text });
  const message = publicMessage(doc);
  bus.emit(EVENTS.CHAT, matchId, message);
  return message;
}

/** Latest messages, oldest first (ready to render). */
async function recent(matchId, limit) {
  requireEngine(matchId);
  const docs = await ChatMessage.find({ matchId }).sort({ createdAt: -1 }).limit(limit).lean();
  return docs.reverse().map(publicMessage);
}

module.exports = { postMessage, recent };
