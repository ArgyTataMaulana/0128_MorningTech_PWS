const express = require("express");
const router = express.Router();

const authController = require("../controller/authController");
const healthController = require("../controller/healthController");
const dashboardController = require("../controller/dashboardController");
const articleController = require("../controller/articleController");
const sourceController = require("../controller/sourceController");
const collectionController = require("../controller/collectionController");
const bookmarkController = require("../controller/bookmarkController");
const analysisController = require("../controller/analysisController");
const chatController = require("../controller/chatController");
const briefingController = require("../controller/briefingController");
const notificationController = require("../controller/notificationController");

const {
  authMiddleware,
  optionalAuthMiddleware
} = require("../middleware/authMiddleware");
const requireRole = require("../middleware/roleMiddleware");
const { authLimiter, aiLimiter } = require("../middleware/rateLimiter");

const protectUser = [authMiddleware, requireRole("user")];

// System
router.get("/health", healthController.checkHealth);

// Auth
router.post("/auth/register", authLimiter, authController.register);
router.post("/auth/login", authLimiter, authController.login);
router.post("/auth/refresh", authLimiter, authController.refresh);
router.post("/auth/logout", ...protectUser, authController.logout);
router.get("/auth/me", ...protectUser, authController.me);
router.put("/auth/preferences", ...protectUser, authController.updatePreferences);

// Dashboard
router.get("/dashboard/summary", ...protectUser, dashboardController.getSummary);

// Articles & Auto-Sync
router.get("/articles", optionalAuthMiddleware, articleController.getAll);
router.post("/articles/sync", ...protectUser, articleController.sync);
router.get("/articles/:id", optionalAuthMiddleware, articleController.getById);
router.get("/cron/sync", articleController.cronSync);

// CRUDS 1: Sources
router.post("/sources", ...protectUser, sourceController.create);
router.post("/sources/validate", ...protectUser, sourceController.validateFeed);
router.get("/sources", ...protectUser, sourceController.getAll);
router.get("/sources/:id", ...protectUser, sourceController.getById);
router.put("/sources/:id", ...protectUser, sourceController.update);
router.delete("/sources/:id", ...protectUser, sourceController.remove);

// CRUDS 2: Collections
router.post("/collections", ...protectUser, collectionController.create);
router.get("/collections", ...protectUser, collectionController.getAll);
router.get("/collections/public/:slug", collectionController.getPublicBySlug);
router.get("/collections/:id", ...protectUser, collectionController.getById);
router.get("/collections/:id/export", ...protectUser, collectionController.exportCollection);
router.put("/collections/:id", ...protectUser, collectionController.update);
router.delete("/collections/:id", ...protectUser, collectionController.remove);

// CRUDS 3: Bookmarks
router.post("/bookmarks", ...protectUser, bookmarkController.create);
router.get("/bookmarks", ...protectUser, bookmarkController.getAll);
router.get("/bookmarks/:id", ...protectUser, bookmarkController.getById);
router.put("/bookmarks/:id", ...protectUser, bookmarkController.update);
router.delete("/bookmarks/:id", ...protectUser, bookmarkController.remove);

// CRUDS 4: Analyses (Groq AI)
router.post("/analyses", ...protectUser, aiLimiter, analysisController.create);
router.get("/analyses", ...protectUser, analysisController.getAll);
router.get("/analyses/export", ...protectUser, analysisController.exportAnalyses);
router.get("/analyses/:id", ...protectUser, analysisController.getById);
router.put("/analyses/:id", ...protectUser, analysisController.update);
router.delete("/analyses/:id", ...protectUser, analysisController.remove);

// CRUDS 5: Chat Sessions & Groq Chatbot
router.post("/chats", ...protectUser, chatController.createSession);
router.get("/chats", ...protectUser, chatController.getAllSessions);
router.get("/chats/:id", ...protectUser, chatController.getSessionById);
router.put("/chats/:id", ...protectUser, chatController.updateSession);
router.delete("/chats/:id", ...protectUser, chatController.deleteSession);
router.post("/chats/:id/messages", ...protectUser, aiLimiter, chatController.sendMessage);
router.post("/chats/:id/messages/stream", ...protectUser, aiLimiter, chatController.sendMessageStream);

// Executive Morning Briefing
router.post("/briefings/generate", ...protectUser, aiLimiter, briefingController.generateBriefing);

// CRUDS 6: Notification Channels (Discord, Slack, Telegram)
router.post("/notifications", ...protectUser, notificationController.create);
router.get("/notifications", ...protectUser, notificationController.getAll);
router.get("/notifications/:id", ...protectUser, notificationController.getById);
router.put("/notifications/:id", ...protectUser, notificationController.update);
router.delete("/notifications/:id", ...protectUser, notificationController.remove);
router.post("/notifications/:id/test", ...protectUser, notificationController.testChannel);

module.exports = router;
