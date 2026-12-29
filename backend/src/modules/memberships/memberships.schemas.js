import { z } from 'zod';

const uuidSchema = z
  .string()
  .uuid('The identifier must be a valid UUID.');

const membershipRoleSchema = z.enum([
  'administrator',
  'staff',
]);

const membershipEmailSchema = z
  .string()
  .trim()
  .toLowerCase()
  .max(254)
  .email('A valid email address is required.');

// Collection routes receive only the restaurant identifier.
export const membershipListParamsSchema = z
  .object({
    restaurantId: uuidSchema,
  })
  .strict();

// Item and action routes receive both identifiers.
export const membershipItemParamsSchema = z
  .object({
    restaurantId: uuidSchema,
    membershipId: uuidSchema,
  })
  .strict();

// User and creator identity come from trusted server-side context.
export const createMembershipSchema = z
  .object({
    email: membershipEmailSchema,
    role: membershipRoleSchema,
  })
  .strict();

// Ordinary role changes cannot assign or remove the Owner role.
export const updateMembershipRoleSchema = z
  .object({
    role: membershipRoleSchema,
  })
  .strict();

// Lifecycle action routes accept no caller-supplied state or metadata.
export const membershipActionBodySchema = z
  .object({})
  .strict()
  .default({});
