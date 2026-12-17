const jwt = require('jsonwebtoken');

/**
 * Exige un token JWT válido en la cabecera Authorization: Bearer <token>.
 * Si es válido, añade req.userId con el id del usuario autenticado.
 */
function requireAuth(req, res, next) {
  const header = req.headers.authorization || '';
  const token = header.startsWith('Bearer ') ? header.slice(7) : null;

  if (!token) {
    return res.status(401).json({ error: 'No autenticado' });
  }

  try {
    const payload = jwt.verify(token, process.env.JWT_SECRET);
    req.userId = payload.sub;
    next();
  } catch (e) {
    return res.status(401).json({ error: 'Token inválido o caducado' });
  }
}

module.exports = { requireAuth };
