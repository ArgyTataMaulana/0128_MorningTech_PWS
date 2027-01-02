const { Op, Sequelize } = require("sequelize");
const db = require("../models");
const { sendSuccess } = require("../utils/response");
const { sendCachedSuccess } = require("../utils/httpCache");

async function getSummary(req, res, next) {
  try {
    const userId = req.user.id;
    const startOfToday = new Date();
    startOfToday.setHours(0, 0, 0, 0);

    const sevenDaysAgo = new Date(startOfToday);
    sevenDaysAgo.setDate(sevenDaysAgo.getDate() - 6);

    const [
      articlesToday,
      totalArticles,
      sources,
      userAnalyses,
      totalBookmarks,
      unreadBookmarks,
      totalCollections,
      totalChatSessions,
      highImpactHighlights,
      recentArticles,
      recentAnalyses
    ] = await Promise.all([
      db.Article.count({
        where: {
          [Op.or]: [
            { published_at: { [Op.gte]: startOfToday } },
            { created_at: { [Op.gte]: startOfToday } }
          ]
        }
      }),
      db.Article.count(),
      db.Source.findAll({
        where: {
          [Op.or]: [{ user_id: null }, { user_id: userId }]
        },
        attributes: ["id", "name", "type", "is_active", "last_synced_at"],
        order: [["id", "ASC"]]
      }),
      db.Analysis.findAll({
        where: { user_id: userId },
        attributes: ["id", "sentiment", "impact_level"]
      }),
      db.Bookmark.count({ where: { user_id: userId } }),
      db.Bookmark.count({ where: { user_id: userId, is_read: false } }),
      db.Collection.count({ where: { user_id: userId } }),
      db.ChatSession.count({ where: { user_id: userId } }),
      db.Analysis.findAll({
        where: { user_id: userId, impact_level: "high" },
        include: [
          {
            model: db.Article,
            as: "article",
            attributes: ["id", "title", "url", "image_url", "published_at"],
            include: [
              {
                model: db.Source,
                as: "source",
                attributes: ["id", "name"]
              }
            ]
          }
        ],
        order: [["created_at", "DESC"]],
        limit: 5
      }),
      db.Article.findAll({
        where: {
          [Op.or]: [
            { published_at: { [Op.gte]: sevenDaysAgo } },
            { created_at: { [Op.gte]: sevenDaysAgo } }
          ]
        },
        attributes: ["published_at", "createdAt"]
      }),
      db.Analysis.findAll({
        where: {
          user_id: userId,
          created_at: { [Op.gte]: sevenDaysAgo }
        },
        attributes: ["createdAt"]
      })
    ]);

    const formatDateKey = (dt) => {
      const d = new Date(dt);
      const y = d.getFullYear();
      const m = String(d.getMonth() + 1).padStart(2, "0");
      const day = String(d.getDate()).padStart(2, "0");
      return `${y}-${m}-${day}`;
    };

    const dailyMap = new Map();
    for (let i = 0; i < 7; i += 1) {
      const d = new Date(sevenDaysAgo);
      d.setDate(sevenDaysAgo.getDate() + i);
      const key = formatDateKey(d);
      dailyMap.set(key, { date: key, articles: 0, analyses: 0 });
    }

    for (const art of recentArticles) {
      const key = formatDateKey(art.published_at || art.createdAt);
      if (dailyMap.has(key)) {
        dailyMap.get(key).articles += 1;
      }
    }

    for (const an of recentAnalyses) {
      const key = formatDateKey(an.createdAt);
      if (dailyMap.has(key)) {
        dailyMap.get(key).analyses += 1;
      }
    }

    const dailyTrend = Array.from(dailyMap.values());

    const sentimentBreakdown = { positive: 0, neutral: 0, negative: 0 };
    const impactBreakdown = { high: 0, medium: 0, low: 0 };

    for (const item of userAnalyses) {
      if (sentimentBreakdown[item.sentiment] !== undefined) {
        sentimentBreakdown[item.sentiment] += 1;
      }
      if (impactBreakdown[item.impact_level] !== undefined) {
        impactBreakdown[item.impact_level] += 1;
      }
    }

    const sourceIds = sources.map((src) => src.id);
    const articleCounts =
      sourceIds.length > 0
        ? await db.Article.findAll({
            attributes: [
              "source_id",
              [Sequelize.fn("COUNT", Sequelize.col("id")), "articleCount"]
            ],
            where: { source_id: sourceIds },
            group: ["source_id"],
            raw: true
          })
        : [];

    const countBySourceId = new Map(
      articleCounts.map((row) => [Number(row.source_id), Number(row.articleCount) || 0])
    );

    const sourceBreakdown = sources.map((src) => ({
      sourceId: src.id,
      name: src.name,
      type: src.type,
      isActive: src.is_active,
      articleCount: countBySourceId.get(src.id) || 0
    }));

    const lastSyncedAt = sources.reduce((latest, src) => {
      if (!src.last_synced_at) return latest;
      const t = new Date(src.last_synced_at);
      return !latest || t > latest ? t : latest;
    }, null);

    return sendCachedSuccess(
      req,
      res,
      200,
      "Ringkasan dashboard berhasil diambil.",
      {
        articlesToday,
        totalArticles,
        totalSources: sources.length,
        totalAnalyses: userAnalyses.length,
        unreadBookmarks,
        totalBookmarks,
        totalCollections,
        totalChatSessions,
        lastSyncedAt,
        sentimentBreakdown,
        impactBreakdown,
        sourceBreakdown,
        highImpactHighlights,
        dailyTrend
      },
      null,
      { isPrivate: true, maxAgeSeconds: 30 }
    );
  } catch (err) {
    return next(err);
  }
}

module.exports = {
  getSummary
};
