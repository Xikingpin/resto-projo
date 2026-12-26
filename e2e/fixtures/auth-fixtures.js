import { randomUUID } from 'node:crypto';
import { test as base } from '@playwright/test';

import {
  assertE2EDatabaseIdentity,
  cleanupE2ECreatedUsers,
  createE2EDatabasePool,
} from '../../backend/scripts/e2e-test-database.js';

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

const TEST_EMAIL_PATTERN =
  /^e2e-auth-[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}@example\.test$/i;

const TEST_PASSWORD = 'E2E-authentication-test-password-2026!';

function validateUserId(userId) {
  if (
    typeof userId !== 'string' ||
    !UUID_PATTERN.test(userId)
  ) {
    throw new Error('Authentication fixture received an invalid user ID.');
  }
}

export const test = base.extend({
  testAccounts: async ({ request }, use) => {
    const pool = createE2EDatabasePool();
    const userIds = new Set();
    const trackedEmails = new Set();

    let fixtureError;
    let cleanupError;

    function trackUser(userId) {
      validateUserId(userId);
      userIds.add(userId);
      return userId;
    }

    function trackEmail(email) {
      if (
        typeof email !== 'string' ||
        !TEST_EMAIL_PATTERN.test(email)
      ) {
        throw new TypeError(
          'Authentication fixture received an invalid test email address.',
        );
      }

      trackedEmails.add(email);
      return email;
    }

    const accounts = {
      async create({
        name = 'E2E Authentication User',
        password = TEST_PASSWORD,
      } = {}) {
        const email = `e2e-auth-${randomUUID()}@example.test`;

        // Track the email before registration so teardown can recover
        // the user even if the request or response handling fails.
        trackEmail(email);

        const response = await request.post(
          '/api/v1/auth/register',
          {
            data: {
              name,
              email,
              password,
            },
          },
        );

        if (response.status() !== 201) {
          throw new Error(
            `E2E account registration failed with HTTP ${response.status()}.`,
          );
        }

        const body = await response.json();
        const userId = trackUser(body.data?.id);

        const storedUser = await pool.query(
          `
            SELECT id, name, email
            FROM public.users
            WHERE id = $1::uuid
          `,
          [userId],
        );

        if (storedUser.rowCount !== 1) {
          throw new Error('Registered E2E account was not persisted.');
        }

        return {
          id: storedUser.rows[0].id,
          name: storedUser.rows[0].name,
          email: storedUser.rows[0].email,
          password,
        };
      },

      trackUser,
      trackEmail,

      async trackByEmail(email) {
        trackEmail(email);

        const result = await pool.query(
          `
            SELECT id
            FROM public.users
            WHERE email = $1
          `,
          [email],
        );

        if (result.rowCount !== 1) {
          throw new Error('Expected exactly one registered E2E account for cleanup.');
        }

        return trackUser(result.rows[0].id);
      },

      async findById(userId) {
        validateUserId(userId);

        const result = await pool.query(
          `
            SELECT id, name, email
            FROM public.users
            WHERE id = $1::uuid
          `,
          [userId],
        );

        return result.rows[0] ?? null;
      },

      async sessionCount(userId) {
        validateUserId(userId);

        const result = await pool.query(
          `
            SELECT COUNT(*)::integer AS count
            FROM public.user_sessions
            WHERE sess ->> 'userId' = $1::text
          `,
          [userId],
        );

        return result.rows[0].count;
      },
    };

    try {
      await assertE2EDatabaseIdentity(pool);
      await use(accounts);
    } catch (error) {
      fixtureError = error;
    }

    try {
      // Recover users created by a registration request even when
      // the test failed before it could read and track the response ID.
      await assertE2EDatabaseIdentity(pool);

      const emails = [...trackedEmails];

      if (emails.length > 0) {
        const result = await pool.query(
          `
            SELECT id
            FROM public.users
            WHERE email = ANY($1::text[])
          `,
          [emails],
        );

        for (const row of result.rows) {
          trackUser(row.id);
        }
      }

      const ids = [...userIds];

      if (ids.length > 0) {
        const cleanup = await cleanupE2ECreatedUsers(pool, ids);

        if (cleanup.users !== ids.length) {
          throw new Error(
            `Expected to remove ${ids.length} E2E users; removed ${cleanup.users}.`,
          );
        }

        const remaining = await pool.query(
          `
            SELECT
              (
                SELECT COUNT(*)::integer
                FROM public.users
                WHERE id = ANY($1::uuid[])
              ) AS users,
              (
                SELECT COUNT(*)::integer
                FROM public.user_sessions
                WHERE sess ->> 'userId' = ANY($2::text[])
              ) AS sessions
          `,
          [ids, ids],
        );

        if (
          remaining.rows[0].users !== 0 ||
          remaining.rows[0].sessions !== 0
        ) {
          throw new Error(
            'Authentication fixture cleanup left users or sessions behind.',
          );
        }
      }
    } catch (error) {
      cleanupError = error;
    }

    try {
      await pool.end();
    } catch (error) {
      cleanupError = cleanupError
        ? new AggregateError(
          [cleanupError, error],
          'Authentication fixture cleanup and pool shutdown both failed.',
        )
        : error;
    }

    if (fixtureError && cleanupError) {
      throw new AggregateError(
        [fixtureError, cleanupError],
        'Authentication test and fixture cleanup both failed.',
      );
    }

    if (fixtureError) {
      throw fixtureError;
    }

    if (cleanupError) {
      throw cleanupError;
    }
  },
});
