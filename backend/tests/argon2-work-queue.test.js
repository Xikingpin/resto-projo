import assert from 'node:assert/strict';
import { test } from 'node:test';

import {
  Argon2CapacityError,
  BoundedWorkQueue,
} from '../src/modules/auth/argon2-work-queue.js';

function createDeferred() {
  let resolve;
  let reject;

  const promise = new Promise((resolvePromise, rejectPromise) => {
    resolve = resolvePromise;
    reject = rejectPromise;
  });

  return { promise, resolve, reject };
}

function createControlledTask(queue, value, startedValues) {
  const started = createDeferred();
  const release = createDeferred();

  const result = queue.run(async () => {
    startedValues.push(value);
    started.resolve();
    await release.promise;
    return value;
  });

  return {
    started: started.promise,
    release: release.resolve,
    result,
  };
}

test('validates concurrency and queue capacity', () => {
  assert.throws(
    () => new BoundedWorkQueue({ concurrency: 0, maxQueue: 1 }),
    RangeError,
  );

  assert.throws(
    () => new BoundedWorkQueue({ concurrency: 1, maxQueue: -1 }),
    RangeError,
  );

  assert.throws(
    () => new BoundedWorkQueue({ concurrency: 1.5, maxQueue: 1 }),
    RangeError,
  );
});

test('runs only the configured number of operations concurrently', async () => {
  const queue = new BoundedWorkQueue({
    concurrency: 2,
    maxQueue: 2,
  });

  const startedValues = [];

  const first = createControlledTask(queue, 1, startedValues);
  const second = createControlledTask(queue, 2, startedValues);
  const third = createControlledTask(queue, 3, startedValues);

  assert.equal(queue.activeCount, 2);
  assert.equal(queue.queuedCount, 1);

  await Promise.all([first.started, second.started]);

  assert.deepEqual(startedValues, [1, 2]);

  first.release();
  assert.equal(await first.result, 1);

  await third.started;
  assert.deepEqual(startedValues, [1, 2, 3]);

  second.release();
  third.release();

  assert.equal(await second.result, 2);
  assert.equal(await third.result, 3);

  assert.equal(queue.activeCount, 0);
  assert.equal(queue.queuedCount, 0);
});

test('preserves FIFO order and rejects work beyond bounded capacity', async () => {
  const queue = new BoundedWorkQueue({
    concurrency: 1,
    maxQueue: 2,
  });

  const startedValues = [];

  const first = createControlledTask(queue, 1, startedValues);
  const second = createControlledTask(queue, 2, startedValues);
  const third = createControlledTask(queue, 3, startedValues);

  assert.equal(queue.activeCount, 1);
  assert.equal(queue.queuedCount, 2);

  let overflowStarted = false;

  await assert.rejects(
    queue.run(async () => {
      overflowStarted = true;
    }),
    Argon2CapacityError,
  );

  assert.equal(overflowStarted, false);

  await first.started;
  first.release();
  assert.equal(await first.result, 1);

  await second.started;
  assert.deepEqual(startedValues, [1, 2]);

  second.release();
  assert.equal(await second.result, 2);

  await third.started;
  assert.deepEqual(startedValues, [1, 2, 3]);

  third.release();
  assert.equal(await third.result, 3);

  assert.equal(queue.activeCount, 0);
  assert.equal(queue.queuedCount, 0);
});

test('continues draining the queue when an operation rejects', async () => {
  const queue = new BoundedWorkQueue({
    concurrency: 1,
    maxQueue: 1,
  });

  const gate = createDeferred();
  const secondStarted = createDeferred();

  const first = queue.run(async () => {
    await gate.promise;
    throw new Error('controlled operation failure');
  });

  const second = queue.run(async () => {
    secondStarted.resolve();
    return 'second operation completed';
  });

  gate.resolve();

  await assert.rejects(first, /controlled operation failure/);
  await secondStarted.promise;

  assert.equal(await second, 'second operation completed');
  assert.equal(queue.activeCount, 0);
  assert.equal(queue.queuedCount, 0);
});

test('supports zero waiting capacity', async () => {
  const queue = new BoundedWorkQueue({
    concurrency: 1,
    maxQueue: 0,
  });

  const gate = createDeferred();

  const first = queue.run(async () => {
    await gate.promise;
    return 'complete';
  });

  await assert.rejects(
    queue.run(async () => 'must not run'),
    Argon2CapacityError,
  );

  gate.resolve();

  assert.equal(await first, 'complete');
  assert.equal(queue.activeCount, 0);
  assert.equal(queue.queuedCount, 0);
});