/**
 * Rate limiting simples em memória, sem dependências externas.
 * Suficiente para a primeira versão; pode ser trocado por Redis depois.
 */

export function createRateLimiter({
  windowMs = 60_000,
  max = 20,
  message = 'Muitas mensagens em pouco tempo. Aguarde um instante e tente novamente.',
} = {}) {
  const hits = new Map();

  const cleanup = () => {
    const current = Date.now();

    for (const [key, entry] of hits) {
      if (entry.resetAt <= current) hits.delete(key);
    }
  };

  const timer = setInterval(cleanup, windowMs);
  timer.unref?.();

  return function rateLimiter(req, res, next) {
    const key = req.ip || req.socket?.remoteAddress || 'unknown';
    const current = Date.now();
    let entry = hits.get(key);

    if (!entry || entry.resetAt <= current) {
      entry = { count: 0, resetAt: current + windowMs };
      hits.set(key, entry);
    }

    entry.count += 1;

    const remaining = Math.max(0, max - entry.count);
    res.setHeader('X-RateLimit-Limit', String(max));
    res.setHeader('X-RateLimit-Remaining', String(remaining));

    if (entry.count > max) {
      const retryAfter = Math.max(1, Math.ceil((entry.resetAt - current) / 1000));
      res.setHeader('Retry-After', String(retryAfter));

      return res.status(429).json({
        error: { code: 'rate_limited', message },
      });
    }

    return next();
  };
}
