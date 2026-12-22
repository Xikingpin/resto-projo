import { z } from 'zod';

const passwordSchema = z
  .string()
  .refine(
    (password) => [...password].length >= 15,
    'Password must contain at least 15 characters.',
  )
  .refine(
    (password) => [...password].length <= 128,
    'Password must not exceed 128 characters.',
  )
  .refine(
    (password) => Buffer.byteLength(password, 'utf8') <= 512,
    'Password must not exceed 512 UTF-8 bytes.',
  );

const loginPasswordSchema = z
  .string()
  .min(1, 'Password is required.')
  .refine(
    (password) => [...password].length <= 128,
    'Password must not exceed 128 characters.',
  )
  .refine(
    (password) => Buffer.byteLength(password, 'utf8') <= 512,
    'Password must not exceed 512 UTF-8 bytes.',
  );

const emailSchema = z
  .string()
  .transform((email) =>
    email.replace(/^ +| +$/g, '').toLowerCase(),
  )
  .pipe(
    z.email({
      error: 'Enter a valid email address.',
    }),
  );

export const registrationSchema = z
  .object({
    name: z
      .string()
      .trim()
      .min(1, 'Name is required.')
      .max(120, 'Name must not exceed 120 characters.'),

    email: emailSchema,

    password: passwordSchema,
  })
  .strict();

export const loginSchema = z
  .object({
    email: emailSchema,
    password: loginPasswordSchema,
  })
  .strict();
