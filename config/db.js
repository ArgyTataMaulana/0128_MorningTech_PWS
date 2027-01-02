const db = require("../models");

const DEFAULT_SOURCES = [
  {
    name: "Dev.to",
    url: "https://dev.to/api/articles",
    type: "devto",
    user_id: null,
    is_active: true
  },
  {
    name: "Hacker News",
    url: "https://hacker-news.firebaseio.com/v0/topstories.json",
    type: "hackernews",
    user_id: null,
    is_active: true
  }
];

async function seedDefaultSources() {
  for (const source of DEFAULT_SOURCES) {
    await db.Source.findOrCreate({
      where: { url: source.url },
      defaults: source
    });
  }
}

async function connectDatabase() {
  try {
    await db.sequelize.authenticate();
    const shouldAutoSync =
      process.env.NODE_ENV !== "production" || process.env.DB_AUTO_SYNC === "true";
    if (shouldAutoSync) {
      await db.sequelize.sync({ alter: true });
    }
    await seedDefaultSources();
  } catch (err) {
    console.error("Database connection failed:", err.message);
    throw err;
  }
}

module.exports = connectDatabase;
