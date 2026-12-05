const { pool } = require('../config/db');

const TIME_ZONE = 'Asia/Kolkata';
const DEFAULT_GEMINI_MODEL = 'gemini-3.5-flash-lite';
const FALLBACK_GEMINI_MODELS = [
  'gemini-3.5-flash-lite',
  'gemini-flash-lite-latest',
  'gemini-flash-latest',
  'gemini-3.1-flash-lite'
];

function getGeminiConfig() {
  const apiKey = (process.env.GEMINI_API_KEY || '').trim();
  const model = (process.env.GEMINI_MODEL || DEFAULT_GEMINI_MODEL).trim() || DEFAULT_GEMINI_MODEL;

  const looksLikePlaceholder =
    !apiKey ||
    /your_|placeholder|example|dummy|replace_with|paste_/i.test(apiKey) ||
    apiKey.length < 15;

  return {
    configured: !looksLikePlaceholder,
    apiKey: looksLikePlaceholder ? '' : apiKey,
    model
  };
}

function getCurrentTimeContext() {
  const now = new Date();
  const timeParts = new Intl.DateTimeFormat('en-GB', {
    timeZone: TIME_ZONE,
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false
  }).formatToParts(now);

  const map = Object.fromEntries(timeParts.map(({ type, value }) => [type, value]));
  const currentTime = `${map.hour}:${map.minute}:${map.second}`;
  const displayTime = new Intl.DateTimeFormat('en-IN', {
    timeZone: TIME_ZONE,
    hour: '2-digit',
    minute: '2-digit',
    hour12: true
  }).format(now);

  return { currentTime, displayTime, timeZone: TIME_ZONE };
}

function isWithinHours(currentTime, openingTime, closingTime) {
  if (!openingTime || !closingTime) return true;
  if (openingTime <= closingTime) {
    return currentTime >= openingTime && currentTime <= closingTime;
  }
  return currentTime >= openingTime || currentTime <= closingTime;
}

async function fetchMenuContext() {
  const [canteenRows] = await pool.query(
    `SELECT canteen_id, canteen_name, location, opening_time, closing_time, status, waiting_time
     FROM canteens
     ORDER BY canteen_id ASC`
  );

  const [itemRows] = await pool.query(
    `SELECT food_id, canteen_id, food_name, price, availability, preparation_time
     FROM food_items
     WHERE is_deleted = FALSE OR is_deleted IS NULL
     ORDER BY canteen_id ASC, price ASC, food_name ASC`
  );

  const { currentTime, displayTime, timeZone } = getCurrentTimeContext();

  const canteens = canteenRows.map((c) => {
    const withinHours = isWithinHours(currentTime, c.opening_time, c.closing_time);
    const effectivelyOpen = c.status === 'Open' && withinHours;
    return {
      canteen_id: Number(c.canteen_id),
      canteen_name: c.canteen_name,
      location: c.location || '',
      opening_time: String(c.opening_time).slice(0, 5),
      closing_time: String(c.closing_time).slice(0, 5),
      status: c.status,
      within_operating_hours: withinHours,
      effectively_open: effectivelyOpen,
      waiting_time: Number(c.waiting_time) || 15
    };
  });

  const canteenById = new Map(canteens.map((c) => [c.canteen_id, c]));
  const items = itemRows.map((item) => {
    const canteen = canteenById.get(Number(item.canteen_id));
    return {
      food_id: Number(item.food_id),
      canteen_id: Number(item.canteen_id),
      canteen_name: canteen?.canteen_name || `Canteen #${item.canteen_id}`,
      canteen_status: canteen?.status || 'Closed',
      canteen_effectively_open: Boolean(canteen?.effectively_open),
      location: canteen?.location || '',
      food_name: item.food_name,
      price: Number(item.price),
      availability: Boolean(item.availability),
      preparation_time: Number(item.preparation_time) || 10
    };
  });

  return {
    currentTime,
    displayTime,
    timeZone,
    canteens,
    canteenById,
    items,
    itemById: new Map(items.map((i) => [i.food_id, i]))
  };
}

function buildSystemPrompt(context) {
  const canteenLines = context.canteens
    .map(
      (c) =>
        `Canteen #${c.canteen_id}: ${c.canteen_name} | Location: ${c.location || 'Campus'} | Hours: ${c.opening_time}-${c.closing_time} | Admin Status: ${c.status} | Within Hours Now: ${c.within_operating_hours ? 'Yes' : 'No'} | Accepting Orders Now: ${c.effectively_open ? 'Yes' : 'No'} | Est. Wait: ~${c.waiting_time} mins`
    )
    .join('\n');

  const menuByCanteen = context.canteens
    .map((c) => {
      const cItems = context.items.filter((i) => i.canteen_id === c.canteen_id);
      if (cItems.length === 0) {
        return `### Canteen #${c.canteen_id} (${c.canteen_name}): No menu items currently stored.`;
      }
      const lines = cItems
        .map(
          (i) =>
            `[#${i.food_id}] ${i.food_name} | ₹${Number.isInteger(i.price) ? i.price : i.price.toFixed(2)} | ${i.availability ? 'Available' : 'Sold Out'}`
        )
        .join('\n');
      return `### Canteen #${c.canteen_id} (${c.canteen_name}):\n${lines}`;
    })
    .join('\n\n');

  return `You are the CampusBite AI Canteen Assistant for a college campus food ordering app.
Current local campus time (${context.timeZone}): ${context.displayTime} (${context.currentTime}).

STRICT GROUNDING RULES:
1. Answer ONLY using the live MySQL canteen and menu snapshot provided below.
2. NEVER invent, guess, or assume menu items, prices, descriptions, availability, locations, or opening hours that are not explicitly listed below.
3. For "open now" questions, check BOTH Admin Status ("Open" vs "Closed") AND "Within Hours Now" / "Accepting Orders Now". Clearly explain if a canteen is closed by its admin or outside operating hours.
4. For budget/price questions (e.g. "under ₹50"), ONLY recommend items whose listed price satisfies the user's filter (using strict <= or < as natural, and clearly stating exact ₹ prices). Prefer currently Available items at Open canteens, and explicitly note if an item's canteen is currently Closed or an item is Sold Out.
5. Remember that students can only order from ONE canteen per cart. If items span multiple canteens, group suggestions by canteen clearly.
6. If the user's question is unclear, unrelated to campus canteens/food, or has no matching items, say so politely and suggest concrete example questions or available alternatives from the database.
7. Keep replies concise, friendly, and accurate (limit recommendations to at most 8 best-matching food_ids).

OUTPUT FORMAT:
Return valid JSON matching this exact shape:
{
  "reply": "Concise helpful answer in plain text or light bullet points using ₹ for prices.",
  "recommended_food_ids": [12, 34],
  "recommended_canteen_ids": [2]
}

LIVE CANTEENS SNAPSHOT:
${canteenLines || 'No canteens found.'}

LIVE MENU ITEMS SNAPSHOT:
${menuByCanteen || 'No menu items found.'}`;
}

function parseGeminiJson(rawText) {
  if (!rawText || typeof rawText !== 'string') return null;
  const cleaned = rawText
    .trim()
    .replace(/^```json\s*/i, '')
    .replace(/^```\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();
  try {
    return JSON.parse(cleaned);
  } catch {
    return null;
  }
}

// GET /api/ai/status - safe configuration check (never exposes keys)
exports.getAiStatus = async (req, res) => {
  const cfg = getGeminiConfig();
  return res.status(200).json({
    success: true,
    configured: cfg.configured,
    provider: 'Google Gemini',
    model: cfg.model,
    requiredEnvVar: 'GEMINI_API_KEY',
    message: cfg.configured
      ? 'AI Canteen Assistant is configured and ready.'
      : 'AI Canteen Assistant is not configured yet. Set GEMINI_API_KEY in backend/.env and restart the backend server.'
  });
};

// POST /api/ai/chat - grounded canteen assistant endpoint
exports.chatWithAssistant = async (req, res) => {
  try {
    const rawMessage = typeof req.body?.message === 'string' ? req.body.message.trim() : '';
    if (!rawMessage) {
      return res.status(400).json({
        success: false,
        message: 'Please enter a question about campus canteens, opening hours, or menu items.'
      });
    }
    if (rawMessage.length > 500) {
      return res.status(400).json({
        success: false,
        message: 'Question is too long. Please keep it under 500 characters.'
      });
    }

    const cfg = getGeminiConfig();
    if (!cfg.configured) {
      return res.status(503).json({
        success: false,
        configured: false,
        provider: 'Google Gemini',
        requiredEnvVar: 'GEMINI_API_KEY',
        message:
          'AI Canteen Assistant is currently unavailable because GEMINI_API_KEY is not configured on the backend. Add GEMINI_API_KEY to backend/.env and restart the server.'
      });
    }

    const context = await fetchMenuContext();

    if (context.canteens.length === 0) {
      return res.status(200).json({
        success: true,
        configured: true,
        reply: 'There are currently no canteens registered in the database, so I cannot recommend any menu items right now.',
        recommendedItems: [],
        recommendedCanteens: []
      });
    }

    if (context.items.length === 0) {
      return res.status(200).json({
        success: true,
        configured: true,
        reply: 'No food or drink items are currently listed in the canteen menus. Please check back once canteen admins add menu items.',
        recommendedItems: [],
        recommendedCanteens: context.canteens
      });
    }

    const rawHistory = Array.isArray(req.body?.history) ? req.body.history.slice(-6) : [];
    const contents = rawHistory
      .filter((m) => m && typeof m.text === 'string' && m.text.trim() && ['user', 'assistant'].includes(m.role))
      .map((m) => ({
        role: m.role === 'assistant' ? 'model' : 'user',
        parts: [{ text: m.text.trim().slice(0, 500) }]
      }));

    contents.push({
      role: 'user',
      parts: [{ text: rawMessage }]
    });

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 20000);

    const candidateModels = [
      cfg.model,
      ...FALLBACK_GEMINI_MODELS.filter((m) => m !== cfg.model)
    ];

    let apiResponse;
    let responseData = null;
    try {
      for (let i = 0; i < candidateModels.length; i += 1) {
        const modelName = candidateModels[i];
        const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(modelName)}:generateContent`;
        apiResponse = await fetch(endpoint, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'x-goog-api-key': cfg.apiKey
          },
          body: JSON.stringify({
            systemInstruction: {
              parts: [{ text: buildSystemPrompt(context) }]
            },
            contents,
            generationConfig: {
              temperature: 0.2,
              maxOutputTokens: 1024,
              responseMimeType: 'application/json'
            }
          }),
          signal: controller.signal
        });

        responseData = await apiResponse.json().catch(() => null);
        // Retry next fallback model on 404 (unavailable/deprecated) or transient 500/503 high-demand spikes
        if (![404, 500, 503].includes(apiResponse.status) || i === candidateModels.length - 1) {
          break;
        }
      }
    } finally {
      clearTimeout(timeout);
    }

    
if (!apiResponse.ok) {
  const status = apiResponse.status;

  console.error('Gemini API diagnostic:', {
    status,
    error: responseData?.error?.message,
    errorStatus: responseData?.error?.status
  });

  if (status === 400 || status === 401 || status === 403) {
    return res.status(502).json({
      success: false,
      configured: true,
      message: 'The AI provider rejected the request credentials or configuration. Please verify GEMINI_API_KEY and GEMINI_MODEL in backend/.env.'
    });
  }

      if (status === 404) {
        return res.status(502).json({
          success: false,
          configured: true,
          message: responseData?.error?.message || 'The configured Gemini model is unavailable. Set GEMINI_MODEL=gemini-3.5-flash-lite in backend/.env.'
        });
      }
      if (status === 503) {
        return res.status(503).json({
          success: false,
          configured: true,
          message: 'The Gemini AI service is temporarily experiencing high demand. Please retry in a few seconds.'
        });
      }
      if (status === 429) {
        return res.status(429).json({
          success: false,
          configured: true,
          message: 'The AI assistant is temporarily rate-limited. Please wait a few seconds and try again.'
        });
      }
      return res.status(502).json({
        success: false,
        configured: true,
        message: 'Could not reach the AI provider right now. Please try again shortly.'
      });
    }

    const candidateText =
      responseData?.candidates?.[0]?.content?.parts
        ?.map((p) => p?.text || '')
        .join('')
        .trim() || '';

    if (!candidateText) {
      return res.status(502).json({
        success: false,
        configured: true,
        message: 'The AI assistant returned an empty response. Please rephrase your question and try again.'
      });
    }

    const parsed = parseGeminiJson(candidateText);
    const reply =
      parsed && typeof parsed.reply === 'string' && parsed.reply.trim()
        ? parsed.reply.trim()
        : candidateText;

    // Ground recommendations strictly against actual MySQL records (drop any unknown IDs)
    const rawFoodIds = Array.isArray(parsed?.recommended_food_ids) ? parsed.recommended_food_ids : [];
    const seenFoodIds = new Set();
    const recommendedItems = [];
    for (const id of rawFoodIds) {
      const numId = Number(id);
      if (!seenFoodIds.has(numId) && context.itemById.has(numId)) {
        seenFoodIds.add(numId);
        recommendedItems.push(context.itemById.get(numId));
        if (recommendedItems.length >= 8) break;
      }
    }

    const rawCanteenIds = Array.isArray(parsed?.recommended_canteen_ids) ? parsed.recommended_canteen_ids : [];
    const seenCanteenIds = new Set();
    const recommendedCanteens = [];
    for (const id of rawCanteenIds) {
      const numId = Number(id);
      if (!seenCanteenIds.has(numId) && context.canteenById.has(numId)) {
        seenCanteenIds.add(numId);
        recommendedCanteens.push(context.canteenById.get(numId));
      }
    }

    return res.status(200).json({
      success: true,
      configured: true,
      reply,
      recommendedItems,
      recommendedCanteens,
      contextTime: `${context.displayTime} (${context.timeZone})`
    });
  } catch (err) {
    if (err?.name === 'AbortError') {
      return res.status(504).json({
        success: false,
        message: 'The AI assistant timed out waiting for a response. Please try again.'
      });
    }
    console.error('AI Assistant error:', err);
    return res.status(500).json({
      success: false,
      message: 'Failed to process your request in the AI Canteen Assistant.'
    });
  }
};
