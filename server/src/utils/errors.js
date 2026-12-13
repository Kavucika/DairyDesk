export class HttpError extends Error {
  constructor(status, message, details = null) {
    super(message);
    this.status = status;
    this.details = details;
  }
}

export function notFound(what = 'Record') {
  return new HttpError(404, `${what} not found.`);
}

export function badRequest(message, details = null) {
  return new HttpError(400, message, details);
}

export function errorHandler(err, req, res, next) {
  if (err instanceof HttpError) {
    return res.status(err.status).json({ error: err.message, details: err.details });
  }
  if (err && err.code === 11000) {
    return res.status(409).json({ error: 'A record with these details already exists (duplicate prevented).' });
  }
  if (err && err.name === 'ValidationError') {
    return res.status(400).json({ error: 'Validation failed.', details: err.message });
  }
  console.error('[error]', err);
  return res.status(500).json({ error: 'Something went wrong on the server.' });
}
