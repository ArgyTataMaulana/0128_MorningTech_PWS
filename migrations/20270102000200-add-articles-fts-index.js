"use strict";

module.exports = {
  async up(queryInterface) {
    await queryInterface.sequelize.query(`
      CREATE INDEX IF NOT EXISTS idx_articles_fts
      ON articles
      USING GIN (
        to_tsvector(
          'simple',
          coalesce(title, '') || ' ' || coalesce(summary, '') || ' ' || coalesce(author, '')
        )
      );
    `);
  },

  async down(queryInterface) {
    await queryInterface.sequelize.query("DROP INDEX IF EXISTS idx_articles_fts;");
  }
};
