const express = require('express');
const router = express.Router();
const aiController = require('../controllers/aiController');

// GET /api/ai/status - Check whether AI provider credentials are configured
router.get('/status', aiController.getAiStatus);

// POST /api/ai/chat - Ask the AI Canteen Assistant grounded in MySQL canteen & menu data
router.post('/chat', aiController.chatWithAssistant);

module.exports = router;
