const DEV_FALLBACK_JWT_SECRET = 'college_canteen_dev_only_jwt_secret_key';

/**
 * Returns JWT signing/verification secret from environment variables.
 * In production, JWT_SECRET must be explicitly configured.
 */
function getJwtSecret() {
  const secret = (process.env.JWT_SECRET || '').trim();
  if (secret) return secret;

  if (process.env.NODE_ENV === 'production') {
    throw new Error('JWT_SECRET environment variable is required in production.');
  }

  return DEV_FALLBACK_JWT_SECRET;
}

module.exports = { getJwtSecret };
