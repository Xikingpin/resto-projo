import { z } from 'zod';

const restaurantNameSchema = z
  .string()
  .trim()
  .min(1, 'Restaurant name is required.');

// Restaurant creation accepts only the restaurant's name.
// The authenticated user and initial Owner membership are assigned
// by trusted server-side application logic.
export const createRestaurantSchema = z
  .object({
    name: restaurantNameSchema,
  })
  .strict();

// Ordinary restaurant updates currently support the restaurant name.
// Lifecycle and ownership changes cannot be supplied through this schema.
export const updateRestaurantSchema = z
  .object({
    name: restaurantNameSchema,
  })
  .strict();

// Validate route parameters before they reach database queries.
export const restaurantIdParamsSchema = z
  .object({
    id: z.string().uuid('Restaurant ID must be a valid UUID.'),
  })
  .strict();