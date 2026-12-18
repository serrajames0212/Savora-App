/** Server configuration helpers. Secrets never leave the server. */
export function jwtSecret(): string {
  const s = process.env.JWT_SECRET;
  if (s && s.length >= 16) return s;
  if (process.env.NODE_ENV === 'production') throw new Error('JWT_SECRET must be set (16+ characters) in production');
  return s || 'paliato-local-dev-secret';
}
