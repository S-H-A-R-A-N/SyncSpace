export function createAuthMiddleware(verifyTokenFn) {
  return async function requireAuth(req, res, next) {
    try {
      const authHeader = req.headers.authorization || '';
      if (!authHeader.startsWith('Bearer ')) {
        return res.status(401).json({
          error: 'Authentication required. Missing Bearer token.',
          code: 'UNAUTHORIZED',
        });
      }

      const token = authHeader.slice('Bearer '.length).trim();
      if (!token) {
        return res.status(401).json({
          error: 'Authentication token is empty.',
          code: 'UNAUTHORIZED',
        });
      }

      const user = await verifyTokenFn(token);
      req.user = user;
      return next();
    } catch (err) {
      if (err.statusCode === 503) {
        return res.status(503).json({
          error: err.message,
          code: 'FIREBASE_NOT_CONFIGURED',
        });
      }
      return res.status(401).json({
        error: 'Invalid or expired authentication token.',
        code: 'INVALID_TOKEN',
      });
    }
  };
}
