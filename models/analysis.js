"use strict";

module.exports = (sequelize, DataTypes) => {
  const Analysis = sequelize.define(
    "Analysis",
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
      article_id: {
        type: DataTypes.INTEGER,
        allowNull: false
      },
      summary_id: {
        type: DataTypes.TEXT,
        allowNull: false
      },
      sentiment: {
        type: DataTypes.ENUM("positive", "neutral", "negative"),
        allowNull: false,
        defaultValue: "neutral"
      },
      impact_level: {
        type: DataTypes.ENUM("low", "medium", "high"),
        allowNull: false,
        defaultValue: "medium"
      },
      key_points: {
        type: DataTypes.JSONB,
        allowNull: false,
        defaultValue: []
      },
      user_note: {
        type: DataTypes.TEXT,
        allowNull: true
      },
      model_used: {
        type: DataTypes.STRING(100),
        allowNull: false,
        defaultValue: "llama-3.1-8b-instant"
      }
    },
    {
      tableName: "analyses",
      underscored: true
    }
  );

  Analysis.associate = (models) => {
    Analysis.belongsTo(models.User, {
      foreignKey: "user_id",
      as: "user",
      onDelete: "CASCADE"
    });
    Analysis.belongsTo(models.Article, {
      foreignKey: "article_id",
      as: "article",
      onDelete: "CASCADE"
    });
  };

  return Analysis;
};
