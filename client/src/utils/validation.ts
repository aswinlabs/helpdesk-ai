import { z } from 'zod'

const CONTROL_CHARS_RE = /[\u0000-\u001F\u007F]/g
const utf8Encoder = new TextEncoder()

export function sanitizeEmailInput(value: string): string {
  return value.replace(CONTROL_CHARS_RE, '')
}

const authCredentialsSchema = z.object({
  email: z
    .string()
    .transform((value) => sanitizeEmailInput(value).trim().toLowerCase())
    .pipe(
      z
        .string()
        .max(254, 'Email must be at most 254 characters.')
        .email('Enter a valid email address.'),
    ),
  password: z.string().refine((value) => {
    const bytes = utf8Encoder.encode(value).length
    return bytes >= 8 && bytes <= 72
  }, 'Password must be 8 to 72 bytes. Emoji and accented letters count as more than one character.'),
})

export function validateAuthCredentials(
  email: string,
  password: string,
):
  | { ok: true; data: { email: string; password: string } }
  | { ok: false; message: string; field: 'email' | 'password' } {
  const result = authCredentialsSchema.safeParse({ email, password })
  if (result.success) {
    return { ok: true, data: result.data }
  }
  return {
    ok: false,
    message: result.error.issues[0]?.message ?? 'Please check your email and password.',
    field: result.error.issues[0]?.path[0] === 'password' ? 'password' : 'email',
  }
}
