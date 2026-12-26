import { env } from '../../config/env.js';

export class Argon2CapacityError extends Error {
  constructor() {
    super('Password hashing capacity is temporarily unavailable.');
    this.name = 'Argon2CapacityError';
    this.code = 'ARGON2_CAPACITY_EXCEEDED';
  }
}

export class BoundedWorkQueue {
  #active = 0;

  #queue = [];

  constructor({ concurrency, maxQueue }) {
    if (!Number.isSafeInteger(concurrency) || concurrency < 1) {
      throw new RangeError('Queue concurrency must be a positive integer.');
    }

    if (!Number.isSafeInteger(maxQueue) || maxQueue < 0) {
      throw new RangeError('Queue capacity must be a non-negative integer.');
    }

    this.concurrency = concurrency;
    this.maxQueue = maxQueue;
  }

  get activeCount() {
    return this.#active;
  }

  get queuedCount() {
    return this.#queue.length;
  }

  run(operation) {
    if (typeof operation !== 'function') {
      return Promise.reject(
        new TypeError('Queued work must be a function.'),
      );
    }

    return new Promise((resolve, reject) => {
      const job = { operation, resolve, reject };

      if (this.#active < this.concurrency) {
        this.#start(job);
        return;
      }

      if (this.#queue.length >= this.maxQueue) {
        reject(new Argon2CapacityError());
        return;
      }

      this.#queue.push(job);
    });
  }

  #start(job) {
    this.#active += 1;

    Promise.resolve()
      .then(job.operation)
      .then(
        (result) => {
          job.resolve(result);
          this.#complete();
        },
        (error) => {
          job.reject(error);
          this.#complete();
        },
      );
  }

  #complete() {
    this.#active -= 1;

    const next = this.#queue.shift();

    if (next) {
      this.#start(next);
    }
  }
}

const argon2WorkQueue = new BoundedWorkQueue({
  concurrency: env.argon2.maxConcurrentOperations,
  maxQueue: env.argon2.maxQueuedOperations,
});

export function runArgon2Operation(operation) {
  return argon2WorkQueue.run(operation);
}