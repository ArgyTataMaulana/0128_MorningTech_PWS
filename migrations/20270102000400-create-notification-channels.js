"use strict";

module.exports = {
  async up(queryInterface) {
    await queryInterface.sequelize.query(`
      CREATE TABLE IF NOT EXISTS notification_channels (
        id SERIAL PRIMARY KEY,
        user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        name VARCHAR(120) NOT NULL,
        channel_type VARCHAR(20) NOT NULL,
        webhook_url TEXT,
        telegram_chat_id VARCHAR(100),
        is_active BOOLEAN NOT NULL DEFAULT true,
        last_sent_at TIMESTAMPTZ,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
    `);
    await queryInterface.sequelize.query(
      "CREATE INDEX IF NOT EXISTS idx_notification_channels_user_active ON notification_channels (user_id, is_active);"
    );
  },

  async down(queryInterface) {
    await queryInterface.sequelize.query("DROP TABLE IF EXISTS notification_channels;");
  }
};
