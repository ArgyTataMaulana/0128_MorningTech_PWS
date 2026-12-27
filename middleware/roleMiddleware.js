const { sendError } = require("../utils/response");

function requireRole(...allowedRoles) {
  return (req, res, next) => {
    if (!req.user) {
      return sendError(res, 401, "Autentikasi diperlukan.");
    }

    if (!allowedRoles.includes(req.user.role)) {
      return sendError(
        res,
        403,
        "Akses ditolak. Role Anda tidak memiliki izin untuk endpoint ini."
      );
    }

    return next();
  };
}

module.exports = requireRole;
