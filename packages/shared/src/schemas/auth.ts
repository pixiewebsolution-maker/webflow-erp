import { z } from 'zod';

const email = z.email('Enter a valid email').trim().toLowerCase().max(254);

/** Rules for a new password. The forms show them as a live checklist; the API enforces them through `newPasswordSchema`. */
export const PASSWORD_RULES = [
  { id: 'length', label: 'At least 8 characters', test: (v: string) => v.length >= 8 },
  { id: 'lower', label: 'One lowercase letter', test: (v: string) => /[a-z]/.test(v) },
  { id: 'upper', label: 'One uppercase letter', test: (v: string) => /[A-Z]/.test(v) },
  { id: 'number', label: 'One number', test: (v: string) => /[0-9]/.test(v) },
] as const;

export const newPasswordSchema = z
  .string()
  .max(128, 'Use at most 128 characters')
  .refine((v) => PASSWORD_RULES.every((r) => r.test(v)), "Password doesn't meet all the rules");
const password = newPasswordSchema;
const name = z.string().trim().min(1, 'Required').max(100);

/**
 * A company logo: an https link, or a small uploaded image sent as a data: URL (PNG, JPEG or WebP,
 * resized in the browser; up to ~300 KB).
 */
export const logoUrlSchema = z
  .string()
  .trim()
  .max(400_000, 'That image is too large')
  .refine(
    (v) => /^https:\/\/\S+$/i.test(v) || /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(v),
    'Use an https:// image link or upload a PNG, JPG or WebP',
  );

/** Step 1 of sign-up: name and email, saved before a password is chosen. */
export const signupStartSchema = z.object({ name, email });
export type SignupStartInput = z.infer<typeof signupStartSchema>;

export const signupSchema = z.object({
  name,
  email,
  password,
  workspaceName: z.string().trim().min(2, 'Enter your company name').max(100),
  logoUrl: logoUrlSchema.nullish(),
});
export type SignupInput = z.infer<typeof signupSchema>;

/** Finishing sign-up after "Continue with Google": the signed Google token plus the company. */
export const signupGoogleSchema = z.object({
  token: z.string().min(20).max(2000),
  workspaceName: z.string().trim().min(2, 'Enter your company name').max(100),
  logoUrl: logoUrlSchema.nullish(),
});
export type SignupGoogleInput = z.infer<typeof signupGoogleSchema>;

export const loginSchema = z.object({
  email,
  password: z.string().min(1, 'Required').max(128),
});
export type LoginInput = z.infer<typeof loginSchema>;

export const forgotPasswordSchema = z.object({ email });
export type ForgotPasswordInput = z.infer<typeof forgotPasswordSchema>;

export const resetPasswordSchema = z.object({
  token: z.string().min(10).max(200),
  password,
});
export type ResetPasswordInput = z.infer<typeof resetPasswordSchema>;

export const tokenSchema = z.object({ token: z.string().min(10).max(200) });
export type TokenInput = z.infer<typeof tokenSchema>;

export const updateMeSchema = z
  .object({
    name: name.optional(),
    timezone: z.string().min(1).max(64).optional(),
  })
  .refine((v) => Object.keys(v).length > 0, 'Nothing to update');
export type UpdateMeInput = z.infer<typeof updateMeSchema>;

export const changePasswordSchema = z.object({
  currentPassword: z.string().min(1).max(128),
  newPassword: password,
});
export type ChangePasswordInput = z.infer<typeof changePasswordSchema>;

export const acceptInvitationSchema = z.object({
  token: z.string().min(10).max(200),
  /** Required only when the invited email has no account yet. */
  name: name.optional(),
  password: password.optional(),
});
export type AcceptInvitationInput = z.infer<typeof acceptInvitationSchema>;
