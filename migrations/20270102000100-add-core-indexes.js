"use strict";

module.exports = {
  async up(queryInterface) {
    await queryInterface.sequelize.query(
      "CREATE INDEX IF NOT EXISTS idx_articles_published_at ON articles (published_at DESC);"
    );
    await queryInterface.sequelize.query(
      "CREATE INDEX IF NOT EXISTS idx_articles_source_id ON articles (source_id);"
    );
    await queryInterface.sequelize.query(
      "CREATE INDEX IF NOT EXISTS idx_analyses_user_created ON analyses (user_id, created_at DESC);"
    );
    await queryInterface.sequelize.query(
      "CREATE INDEX IF NOT EXISTS idx_bookmarks_user_read ON bookmarks (user_id, is_read);"
    );
    await queryInterface.sequelize.query(
      "CREATE INDEX IF NOT EXISTS idx_refresh_tokens_user_revoked ON refresh_tokens (user_id, revoked_at);"
    );
  },

  async down(queryInterface) {
    await queryInterface.sequelize.query("DROP INDEX IF EXISTS idx_articles_published_at;");
    await queryInterface.sequelize.query("DROP INDEX IF EXISTS idx_articles_source_id;");
    await queryInterface.sequelize.query("DROP INDEX IF EXISTS idx_analyses_user_created;");
    await queryInterface.sequelize.query("DROP INDEX IF EXISTS idx_bookmarks_user_read;");
    await queryInterface.sequelize.query("DROP INDEX IF EXISTS idx_refresh_tokens_user_revoked;");
  }
};
