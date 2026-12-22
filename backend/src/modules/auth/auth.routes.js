import { Router } from 'express';

import { registrationSchema } from './auth.schemas.js';
import { registerUser, RegistrationError } from './auth.service.js';

const router = Router();

router.post('/register', async (req, res, next) => {
  const validation = registrationSchema.safeParse(req.body);

  if (!validation.success) {
    return res.status(400).json({
      error: {
        code: 'VALIDATION_ERROR',
        message: 'The registration details are invalid.',
      },
    });
  }

  try {
    const user = await registerUser(validation.data);

    return res.status(201).json({
      data: {
        id: user.id,
        name: user.name,
        email: user.email,
        created_at: user.created_at,
      },
    });
  } catch (error) {
    if (error instanceof RegistrationError) {
      return res.status(409).json({
        error: {
          code: error.code,
          message: error.message,
        },
      });
    }

    return next(error);
  }
});

export default router;
