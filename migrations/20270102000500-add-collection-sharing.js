"use strict";

module.exports = {
  async up(queryInterface) {
    await queryInterface.sequelize.query(
      "ALTER TABLE collections ADD COLUMN IF NOT EXISTS is_public BOOLEAN NOT NULL DEFAULT false;"
    );
    await queryInterface.sequelize.query(
      "ALTER TABLE collections ADD COLUMN IF NOT EXISTS share_slug VARCHAR(80);"
    );
    await queryInterface.sequelize.query(
      "CREATE UNIQUE INDEX IF NOT EXISTS idx_collections_share_slug ON collections (share_slug) WHERE share_slug IS NOT NULL;"
    );
  },

  async down(queryInterface) {
    await queryInterface.sequelize.query("DROP INDEX IF EXISTS idx_collections_share_slug;");
    await queryInterface.sequelize.query("ALTER TABLE collections DROP COLUMN IF EXISTS share_slug;");
    await queryInterface.sequelize.query("ALTER TABLE collections DROP COLUMN IF EXISTS is_public;");
  }
};
