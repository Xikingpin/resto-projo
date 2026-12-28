import { randomUUID } from 'node:crypto';

// Always generate a server-owned identifier.
// Never trust or reflect a caller-supplied X-Request-Id value.
export function requestId(req, res, next) {
  const id = randomUUID();

  req.id = id;
  res.setHeader('X-Request-Id', id);

  return next();
}
