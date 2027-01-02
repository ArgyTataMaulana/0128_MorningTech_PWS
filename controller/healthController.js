const { Op } = require("sequelize");
const db = require("../models");
const { sendSuccess, sendError } = require("../utils/response");

async function checkHealth(req, res) {
  const start = Date.now();
  try {
    await db.sequelize.authenticate();
    const latencyMs = Date.now() - start;

    const [totalArticles, latestSource] = await Promise.all([
      db.Article.count(),
      db.Source.findOne({
        where: { last_synced_at: { [Op.ne]: null } },
        order: [["last_synced_at", "DESC"]],
        attributes: ["last_synced_at"]
      })
    ]);

    return sendSuccess(res, 200, "Layanan MorningTech sehat.", {
      status: "ok",
      service: "MorningTech API",
      environment: process.env.NODE_ENV || "development",
      uptimeSeconds: Math.floor(process.uptime()),
      timestamp: new Date().toISOString(),
      database: {
        status: "connected",
        latencyMs
      },
      sync: {
        totalArticles,
        lastSyncedAt: latestSource ? latestSource.last_synced_at : null
      }
    });
  } catch (err) {
    return sendError(res, 503, "Layanan database tidak tersedia.", [
      {
        database: "disconnected",
        message: err.message
      }
    ]);
  }
}

module.exports = {
  checkHealth
};
