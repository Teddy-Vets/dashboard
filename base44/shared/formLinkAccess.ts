// Resolves a public form link token to its FormLinks record.
// Returns { link } on success or { error, status } when the token is missing, unknown, expired or of the wrong type.
const LINK_TTL_MS = 72 * 60 * 60 * 1000;

export async function resolveFormLink(base44, token, expectedType) {
  if (!token || typeof token !== 'string') return { error: 'Missing token', status: 400 };
  const links = await base44.asServiceRole.entities.FormLinks.filter({ token });
  const link = links?.[0];
  if (!link || link.token !== token) return { error: 'Link not found or expired', status: 404 };
  if (Date.now() - new Date(link.created_date).getTime() > LINK_TTL_MS) {
    return { error: 'Link has expired', status: 410 };
  }
  if (link.form_type !== expectedType || !link.form_id) {
    return { error: 'Invalid link for this form', status: 403 };
  }
  return { link };
}

// Copies only the allowed keys from an untrusted payload
export function pickFields(source, allowed) {
  const out = {};
  for (const key of allowed) {
    if (source[key] !== undefined) out[key] = source[key];
  }
  return out;
}