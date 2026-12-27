'use strict';
// Words/phrases for the FAST local abuse filter (English + Hinglish). Matched after normalisation
// (lower-case, leetspeak undone, repeated letters collapsed). Gemini adds nuance on top when available.

// Whole-word matches
const WORDS = [
  'fuck', 'fucker', 'fucking', 'motherfucker', 'shit', 'bitch', 'bastard', 'asshole', 'dickhead', 'cunt',
  'slut', 'whore', 'retard', 'retarded', 'faggot', 'nigger', 'nigga', 'idiot', 'idiots', 'moron', 'imbecile',
  'dumbass', 'scumbag', 'jackass', 'kys',
  'madarchod', 'bhenchod', 'behenchod', 'chutiya', 'chotiya', 'chootiya', 'chutiye', 'chutiyapa', 'gandu', 'gaandu', 'harami',
  'haramzada', 'haramkhor', 'bhosdike', 'bhosdi', 'bhosadike', 'randi', 'kutta', 'kutte', 'kamina', 'kamine',
  'bsdk', 'bkl', 'mc', 'bc', 'lund', 'lauda', 'lawde', 'chodu',
];

// Long words that are also caught when hidden with spaces/punctuation ("m a d a r c h o d")
const SQUASHED = [
  'motherfucker', 'madarchod', 'bhenchod', 'behenchod', 'chutiya', 'chotiya', 'chotiya', 'chootiya', 'bhosdike', 'haramzada', 'asshole',
  'dickhead', 'faggot', 'nigger', 'bhosadike',
];

// Targeted insults and threats
const PATTERNS = [
  /\b(you|u|ur|youre|your|tum|tu|tera|teri)\b.{0,25}\b(idiot|moron|stupid|dumb|loser|trash|garbage|useless|pathetic|scum|ugly|clown|jerk|fool|worthless)\b/,
  /\b(kill|murder|rape|stab|shoot|hurt|beat)\b.{0,15}\b(you|u|yourself|urself|him|her|them|everyone)\b/,
  /\b(i|we)\b.{0,10}\b(will|ll|gonna|going to)\b.{0,20}\b(kill|find|hurt|beat|destroy|stab|shoot)\b/,
  /\bgo\b.{0,5}\bdie\b/,
  /\bkill\s*(your|ur)\s*self\b/,
  /\bhate\s+(you|u)\b/,
  /\b(mar|maar)\s+(dunga|dalunga|denge)\b/,
  /\b(tujhe|tumhe|usse)\b.{0,15}\b(maar|mar)\b/,
];

module.exports = { WORDS, SQUASHED, PATTERNS };
