import { Router } from 'express';

import {
  requireAuthenticatedSession,
} from '../auth/session.auth.js';

const router = Router();

// Retrieve the authenticated user's own public profile.
router.get('/me', requireAuthenticatedSession, (req, res) => {
  const {
    id,
    name,
    email,
    created_at,
    updated_at,
  } = req.authenticatedUser;

  return res.status(200).json({
    data: {
      user: {
        id,
        name,
        email,
        created_at,
        updated_at,
      },
    },
  });
});

export default router;