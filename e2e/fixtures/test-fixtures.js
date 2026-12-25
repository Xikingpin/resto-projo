import { randomUUID } from 'node:crypto';
import { test as base } from '@playwright/test';
import {
  assertE2EDatabaseIdentity,
  cleanupE2ECreatedUsers,
  createE2EDatabasePool,
} from '../../backend/scripts/e2e-test-database.js';

export const test = base.extend({
  disposableUser: async ({ request }, use) => {
    const pool = createE2EDatabasePool();

    const password = 'E2E-infrastructure-test-password-2026!';
    const email = `e2e-${randomUUID()}@example.test`;

    let userId;

    let fixtureError;
    let cleanupError;

    try {
      await assertE2EDatabaseIdentity(pool);

      const registrationResponse = await request.post(
        '/api/v1/auth/register',
        {
          data: {
            name: 'E2E Test User',
            email,
            password,
          },
        },
      );

      if (registrationResponse.status() !== 201) {
        throw new Error(
          `E2E test user registration failed with HTTP ${registrationResponse.status()}.`,
        );
      }

      const registrationBody = await registrationResponse.json();

      userId = registrationBody.data?.id;

      if (
        typeof userId !== 'string' ||
        !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(userId)
      ) {
        throw new Error('Registration did not return a valid user ID.');
      }

      const storedUser = await pool.query(
        `
          SELECT id, name, email
          FROM public.users
          WHERE id = $1
        `,
        [userId],
      );

      if (storedUser.rowCount !== 1) {
        throw new Error('Registered E2E user was not found in PostgreSQL.');
      }

      const loginResponse = await request.post(
        '/api/v1/auth/login',
        {
          data: {
            email,
            password,
          },
        },
      );

      if (loginResponse.status() !== 200) {
        throw new Error(
          `E2E test user login failed with HTTP ${loginResponse.status()}.`,
        );
      }

      const loginBody = await loginResponse.json();
      const csrfToken = loginBody.data?.csrf_token;

      if (
        typeof csrfToken !== 'string' ||
        !/^[a-f0-9]{64}$/i.test(csrfToken)
      ) {
        throw new Error('Login did not return a valid CSRF token.');
      }

      const sessionResponse = await request.get(
        '/api/v1/auth/session',
      );

      if (sessionResponse.status() !== 200) {
        throw new Error(
          `Authenticated session verification failed with HTTP ${sessionResponse.status()}.`,
        );
      }

      const sessionBody = await sessionResponse.json();

      if (sessionBody.data?.user?.id !== userId) {
        throw new Error('Authenticated session belongs to an unexpected user.');
      }

      if (sessionBody.data?.csrf_token !== csrfToken) {
        throw new Error('Persisted session returned an unexpected CSRF token.');
      }

      const sessions = await pool.query(
        `
          SELECT COUNT(*)::integer AS count
          FROM public.user_sessions
          WHERE sess ->> 'userId' = $1
        `,
        [userId],
      );

      if (sessions.rows[0].count !== 1) {
        throw new Error('Expected exactly one persisted E2E session.');
      }

      await use({
        id: userId,
        name: storedUser.rows[0].name,
        email: storedUser.rows[0].email,
        authenticated: true,
        csrfToken,
      });
    } catch (error) {
      fixtureError = error;
    }

    try {
      if (userId) {
        const cleanup = await cleanupE2ECreatedUsers(
          pool,
          [userId],
        );

        if (cleanup.sessions < 1 || cleanup.users !== 1) {
          throw new Error(
            'E2E cleanup did not remove the expected session and user records.',
          );
        }

        const remaining = await pool.query(
          `
            SELECT
              (
                SELECT COUNT(*)
                FROM public.users
                WHERE id = $1::uuid
              )::integer AS users,
              (
                SELECT COUNT(*)
                FROM public.user_sessions
                WHERE sess ->> 'userId' = $2::text
              )::integer AS sessions
          `,
          [userId, userId],
        );

        if (
          remaining.rows[0].users !== 0 ||
          remaining.rows[0].sessions !== 0
        ) {
          throw new Error(
            'E2E cleanup verification found leftover user or session records.',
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
          'E2E cleanup and database pool shutdown both failed.',
        )
        : error;
    }

    if (fixtureError && cleanupError) {
      throw new AggregateError(
        [fixtureError, cleanupError],
        'E2E fixture execution and cleanup both failed.',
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