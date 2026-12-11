import { z } from 'zod';
import { LIMITS } from '../constants/app';

/**
 * Input contracts for authentication.
 * Both the forms and the server actions validate with these.
 */

export const emailSchema = z
  .string()
  .trim()
  .toLowerCase()
  .min(3, 'Enter your email address.')
  .max(254, 'This email address is too long.')
  .email('Enter a valid email address.');

export const passwordSchema = z
  .string()
  .min(LIMITS.passwordMin, `Use at least ${LIMITS.passwordMin} characters.`)
  .max(LIMITS.passwordMax, `Use at most ${LIMITS.passwordMax} characters.`)
  .refine((value) => value.trim().length > 0, 'Enter a password.');

export const displayNameSchema = z
  .string()
  .trim()
  .max(LIMITS.displayNameMax, `Use at most ${LIMITS.displayNameMax} characters.`)
  .optional()
  .transform((value) => (value ? value : undefined));

export const inviteCodeSchema = z
  .string()
  .trim()
  .max(200)
  .optional()
  .transform((value) => (value ? value : undefined));

export const signInSchema = z.object({
  email: emailSchema,
  password: z.string().min(1, 'Enter your password.'),
});

export const signUpSchema = z.object({
  email: emailSchema,
  password: passwordSchema,
  displayName: displayNameSchema,
  inviteCode: inviteCodeSchema,
});

export const passwordResetRequestSchema = z.object({
  email: emailSchema,
});

export const newPasswordSchema = z.object({
  password: passwordSchema,
});

export type SignInInput = z.infer<typeof signInSchema>;
export type SignUpInput = z.infer<typeof signUpSchema>;
export type PasswordResetRequestInput = z.infer<typeof passwordResetRequestSchema>;
export type NewPasswordInput = z.infer<typeof newPasswordSchema>;

/** Turn a ZodError into the `details` shape of `ApiError`. */
export function toFieldErrors(error: z.ZodError): Record<string, string[]> {
  const fields: Record<string, string[]> = {};
  for (const issue of error.issues) {
    const key = issue.path.length > 0 ? issue.path.join('.') : 'form';
    fields[key] = [...(fields[key] ?? []), issue.message];
  }
  return fields;
}
