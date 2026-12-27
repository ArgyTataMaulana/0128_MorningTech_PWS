const { sendError } = require("../utils/response");

function errorHandler(err, req, res, next) {
  if (res.headersSent) {
    return next(err);
  }

  if (err && err.type === "entity.parse.failed") {
    return sendError(res, 400, "Format JSON pada body request tidak valid.");
  }

  if (err && err.name === "SequelizeUniqueConstraintError") {
    const field = err.errors && err.errors[0] ? err.errors[0].path : "data";
    return sendError(res, 409, `Data duplikat pada field ${field}.`);
  }

  if (err && err.name === "SequelizeValidationError") {
    const details = err.errors ? err.errors.map((e) => e.message) : undefined;
    return sendError(res, 400, "Validasi data gagal.", details);
  }

  if (err && err.name === "SequelizeForeignKeyConstraintError") {
    return sendError(res, 400, "Referensi relasi data tidak ditemukan.");
  }

  const statusCode = err && err.statusCode ? err.statusCode : 500;
  const message =
    statusCode >= 500
      ? err && err.publicMessage
        ? err.publicMessage
        : "Terjadi kesalahan internal pada server."
      : err.message;

  if (statusCode >= 500) {
    console.error("[Server Error]", err && err.message ? err.message : err);
  }

  return sendError(res, statusCode, message);
}

module.exports = errorHandler;
