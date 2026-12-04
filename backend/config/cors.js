function normalizeOrigin(origin) {
  return String(origin || '').trim().replace(/\/+$/, '');
}

/**
 * Builds allowed CORS origins from FRONTEND_URL and CORS_ORIGINS.
 * In non-production environments, common localhost dev/preview origins are included.
 */
function getAllowedOrigins() {
  const configured = [process.env.FRONTEND_URL, process.env.CORS_ORIGINS]
    .filter(Boolean)
    .flatMap((val) => val.split(','))
    .map(normalizeOrigin)
    .filter(Boolean);

  if (process.env.NODE_ENV !== 'production') {
    configured.push(
      'http://localhost:3000',
      'http://127.0.0.1:3000',
      'http://localhost:5173',
      'http://127.0.0.1:5173',
      'http://localhost:4173',
      'http://127.0.0.1:4173'
    );
  }

  return new Set(configured);
}

function isOriginAllowed(origin) {
  // Allow same-origin, server-to-server, curl, and health probes with no Origin header
  if (!origin) return true;

  const allowed = getAllowedOrigins();
  if (allowed.size === 0 && process.env.NODE_ENV !== 'production') {
    return true;
  }

  return allowed.has(normalizeOrigin(origin));
}

const corsOptions = {
  origin(origin, callback) {
    if (isOriginAllowed(origin)) {
      return callback(null, true);
    }
    const err = new Error(`CORS blocked for origin: ${origin}`);
    err.status = 403;
    return callback(err);
  },
  credentials: true
};

module.exports = {
  getAllowedOrigins,
  isOriginAllowed,
  corsOptions
};
