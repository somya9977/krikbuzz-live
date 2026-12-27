'use strict';

/**
 * Runs async functions strictly one after another.
 * We use it so two balls can never be created at the same time
 * (that is what guarantees unique, increasing sequence numbers).
 */
class Mutex {
  constructor() {
    this.tail = Promise.resolve();
  }

  run(fn) {
    const result = this.tail.then(() => fn());
    // Keep the chain alive even if fn() fails, otherwise one error would block every later ball.
    this.tail = result.catch(() => {});
    return result;
  }
}

module.exports = Mutex;
