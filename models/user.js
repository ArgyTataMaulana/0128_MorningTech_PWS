"use strict";

module.exports = (sequelize, DataTypes) => {
  const User = sequelize.define(
    "User",
    {
      id: {
        type: DataTypes.INTEGER,
        primaryKey: true,
        autoIncrement: true
      },
      nama: {
        type: DataTypes.STRING(120),
        allowNull: false
      },
      email: {
        type: DataTypes.STRING(160),
        allowNull: false,
        unique: true,
        validate: {
          isEmail: true
        }
      },
      password: {
        type: DataTypes.STRING(255),
        allowNull: false
      },
      role: {
        type: DataTypes.STRING(30),
        allowNull: false,
        defaultValue: "user"
      },
      interests: {
        type: DataTypes.JSONB,
        allowNull: false,
        defaultValue: []
      }
    },
    {
      tableName: "users",
      underscored: true
    }
  );

  User.associate = (models) => {
    User.hasMany(models.RefreshToken, {
      foreignKey: "user_id",
      as: "refreshTokens",
      onDelete: "CASCADE"
    });
    User.hasMany(models.Source, {
      foreignKey: "user_id",
      as: "sources",
      onDelete: "CASCADE"
    });
    User.hasMany(models.Collection, {
      foreignKey: "user_id",
      as: "collections",
      onDelete: "CASCADE"
    });
    User.hasMany(models.Bookmark, {
      foreignKey: "user_id",
      as: "bookmarks",
      onDelete: "CASCADE"
    });
    User.hasMany(models.Analysis, {
      foreignKey: "user_id",
      as: "analyses",
      onDelete: "CASCADE"
    });
    User.hasMany(models.ChatSession, {
      foreignKey: "user_id",
      as: "chatSessions",
      onDelete: "CASCADE"
    });
    User.hasMany(models.NotificationChannel, {
      foreignKey: "user_id",
      as: "notificationChannels",
      onDelete: "CASCADE"
    });
    User.belongsToMany(models.Article, {
      through: models.Bookmark,
      foreignKey: "user_id",
      otherKey: "article_id",
      as: "bookmarkedArticles"
    });
  };

  return User;
};
