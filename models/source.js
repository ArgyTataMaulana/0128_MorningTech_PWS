"use strict";

module.exports = (sequelize, DataTypes) => {
  const Source = sequelize.define(
    "Source",
    {
      id: {
        type: DataTypes.INTEGER,
        primaryKey: true,
        autoIncrement: true
      },
      user_id: {
        type: DataTypes.INTEGER,
        allowNull: true
      },
      name: {
        type: DataTypes.STRING(120),
        allowNull: false
      },
      url: {
        type: DataTypes.TEXT,
        allowNull: false,
        unique: true
      },
      type: {
        type: DataTypes.ENUM("devto", "hackernews", "rss", "custom"),
        allowNull: false,
        defaultValue: "rss"
      },
      is_active: {
        type: DataTypes.BOOLEAN,
        allowNull: false,
        defaultValue: true
      },
      last_synced_at: {
        type: DataTypes.DATE,
        allowNull: true
      }
    },
    {
      tableName: "sources",
      underscored: true
    }
  );

  Source.associate = (models) => {
    Source.belongsTo(models.User, {
      foreignKey: "user_id",
      as: "owner",
      onDelete: "CASCADE"
    });
    Source.hasMany(models.Article, {
      foreignKey: "source_id",
      as: "articles",
      onDelete: "CASCADE"
    });
  };

  return Source;
};
