import { z } from 'zod';

/** Parameter Argon2id (rekomendasi OWASP: m=19 MiB, t=2, p=1). Algoritma default @node-rs/argon2 = Argon2id. */
export const ARGON2_OPTIONS = {
  memoryCost: 19456,
  timeCost: 2,
  parallelism: 1,
} as const;

/** Aturan password baru: minimal 10 karakter, ada huruf dan angka. */
export const newPasswordSchema = z
  .string()
  .min(10, 'Kata sandi minimal 10 karakter')
  .max(128, 'Kata sandi maksimal 128 karakter')
  .regex(/[A-Za-z]/, 'Kata sandi harus berisi huruf')
  .regex(/[0-9]/, 'Kata sandi harus berisi angka');

export const loginSchema = z.object({
  username: z.string().trim().toLowerCase().min(1, 'Username wajib diisi').max(64),
  password: z.string().min(1, 'Kata sandi wajib diisi').max(128),
});

export const changePasswordSchema = z.object({
  currentPassword: z.string().min(1).max(128),
  newPassword: newPasswordSchema,
});
