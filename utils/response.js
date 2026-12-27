function sendSuccess(res, statusCode, message, data = null, meta = null) {
  const payload = {
    success: true,
    message
  };

  if (data !== null && data !== undefined) {
    payload.data = data;
  }

  if (meta !== null && meta !== undefined) {
    payload.meta = meta;
  }

  return res.status(statusCode).json(payload);
}

function sendError(res, statusCode, message, details = null) {
  const payload = {
    success: false,
    message
  };

  if (details !== null && details !== undefined) {
    payload.details = details;
  }

  return res.status(statusCode).json(payload);
}

function parsePositiveInt(value, fallback = null) {
  const parsed = Number.parseInt(value, 10);
  if (Number.isNaN(parsed) || parsed <= 0) {
    return fallback;
  }
  return parsed;
}

module.exports = {
  sendSuccess,
  sendError,
  parsePositiveInt
};
