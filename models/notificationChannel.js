"use strict";

module.exports = (sequelize, DataTypes) => {
  const NotificationChannel = sequelize.define(
    "NotificationChannel",
    {
      id: {
        type: DataTypes.INTEGER,
        primaryKey: true,
        autoIncrement: true
      },
      user_id: {
        type: DataTypes.INTEGER,
        allowNull: false
      },
      name: {
        type: DataTypes.STRING(120),
        allowNull: false
      },
      channel_type: {
        type: DataTypes.STRING(20),
        allowNull: false,
        validate: {
          isIn: [["discord", "slack", "telegram"]]
        }
      },
      webhook_url: {
        type: DataTypes.TEXT,
        allowNull: true
      },
      telegram_chat_id: {
        type: DataTypes.STRING(100),
        allowNull: true
      },
      is_active: {
        type: DataTypes.BOOLEAN,
        allowNull: false,
        defaultValue: true
      },
      last_sent_at: {
        type: DataTypes.DATE,
        allowNull: true
      }
    },
    {
      tableName: "notification_channels",
      underscored: true
    }
  );

  NotificationChannel.associate = (models) => {
    NotificationChannel.belongsTo(models.User, {
      foreignKey: "user_id",
      as: "user",
      onDelete: "CASCADE"
    });
  };

  return NotificationChannel;
};
