const crypto = require('crypto');
const fs = require('fs');
const { GoogleAuth, JWT } = require('google-auth-library');
const { pool } = require('../config/db');

const TIME_ZONE = 'Asia/Kolkata';
const AI_REQUEST_TIMEOUT_MS =
  Number(process.env.AI_TIMEOUT_MS) > 0 ? Number(process.env.AI_TIMEOUT_MS) : 20000;

const DEFAULT_GEMINI_MODEL = 'gemini-3.5-flash-lite';
const FALLBACK_GEMINI_MODELS = [
  'gemini-3.5-flash-lite',
  'gemini-flash-lite-latest',
  'gemini-flash-latest',
  'gemini-3.1-flash-lite'
];

const DEFAULT_VERTEX_LOCATION = 'us-central1';
const DEFAULT_VERTEX_MODEL = 'gemini-2.5-flash';
const FALLBACK_VERTEX_MODELS = ['gemini-2.5-flash', 'gemini-2.5-flash-lite'];
const VERTEX_SCOPE = 'https://www.googleapis.com/auth/cloud-platform';

let cachedVertexAuth = { fingerprint: '', client: null };

function sanitizeLogText(text) {
  return String(text || '')
    .replace(/AIza[0-9A-Za-z_-]{20,}/g, '[REDACTED_API_KEY]')
    .replace(/Bearer\s+[0-9A-Za-z._-]+/gi, 'Bearer [REDACTED_TOKEN]')
    .replace(/-----BEGIN [^-]+-----[\s\S]*?-----END [^-]+-----/g, '[REDACTED_PRIVATE_KEY]');
}

function looksLikePlaceholderValue(value) {
  const trimmed = String(value || '').trim();
  return !trimmed || /your_|placeholder|example|dummy|replace_with|paste_/i.test(trimmed);
}

function parseServiceAccountJson(rawValue) {
  const trimmed = String(rawValue || '').trim();
  if (!trimmed) {
    return { credentials: null, error: null };
  }
  if (looksLikePlaceholderValue(trimmed)) {
    return { credentials: null, error: 'GOOGLE_SERVICE_ACCOUNT_JSON contains a placeholder value.' };
  }

  let jsonText = trimmed;
  if (!jsonText.startsWith('{')) {
    try {
      const decoded = Buffer.from(trimmed, 'base64').toString('utf8').trim();
      if (decoded.startsWith('{')) {
        jsonText = decoded;
      }
    } catch {
      // Fall through to JSON validation error below
    }
  }

  let parsed;
  try {
    parsed = JSON.parse(jsonText);
  } catch {
    return { credentials: null, error: 'GOOGLE_SERVICE_ACCOUNT_JSON is not valid JSON or base64 JSON.' };
  }

  const valid =
    parsed &&
    typeof parsed === 'object' &&
    typeof parsed.client_email === 'string' &&
    parsed.client_email.includes('@') &&
    typeof parsed.private_key === 'string' &&
    parsed.private_key.includes('BEGIN');

  if (!valid) {
    return {
      credentials: null,
      error: 'GOOGLE_SERVICE_ACCOUNT_JSON must include client_email and private_key fields.'
    };
  }

  return { credentials: parsed, error: null };
}

function getVertexConfig() {
  const rawJson = (process.env.GOOGLE_SERVICE_ACCOUNT_JSON || '').trim();
  const keyFileEnv = (process.env.GOOGLE_APPLICATION_CREDENTIALS || '').trim();
  const envProjectId = (process.env.VERTEX_PROJECT_ID || process.env.GOOGLE_CLOUD_PROJECT || '').trim();
  const location =
    (process.env.VERTEX_LOCATION || process.env.GOOGLE_CLOUD_LOCATION || DEFAULT_VERTEX_LOCATION).trim() ||
    DEFAULT_VERTEX_LOCATION;
  const model = (process.env.VERTEX_MODEL || DEFAULT_VERTEX_MODEL).trim() || DEFAULT_VERTEX_MODEL;

  let credentials = null;
  let keyFile = '';
  let configError = null;
  let projectId = looksLikePlaceholderValue(envProjectId) ? '' : envProjectId;

  if (rawJson) {
    const parsed = parseServiceAccountJson(rawJson);
    if (parsed.error) {
      configError = parsed.error;
    } else {
      credentials = parsed.credentials;
      if (!projectId && credentials.project_id && !looksLikePlaceholderValue(credentials.project_id)) {
        projectId = String(credentials.project_id).trim();
      }
    }
  } else if (keyFileEnv && !looksLikePlaceholderValue(keyFileEnv)) {
    if (!fs.existsSync(keyFileEnv)) {
      configError = 'GOOGLE_APPLICATION_CREDENTIALS file path does not exist on the server.';
    } else {
      keyFile = keyFileEnv;
      if (!projectId) {
        try {
          const fileObj = JSON.parse(fs.readFileSync(keyFileEnv, 'utf8'));
          if (fileObj?.project_id && !looksLikePlaceholderValue(fileObj.project_id)) {
            projectId = String(fileObj.project_id).trim();
          }
        } catch {
          configError = 'GOOGLE_APPLICATION_CREDENTIALS file is not valid JSON.';
        }
      }
    }
  }

  const hasCredentialSource = Boolean(credentials || keyFile);
  if (hasCredentialSource && !projectId && !configError) {
    configError = 'VERTEX_PROJECT_ID (or project_id in the service account JSON) is missing.';
  } else if (!hasCredentialSource && projectId && !configError) {
    configError =
      'VERTEX_PROJECT_ID is set, but GOOGLE_SERVICE_ACCOUNT_JSON or GOOGLE_APPLICATION_CREDENTIALS is missing.';
  }

  return {
    configured: Boolean(hasCredentialSource && projectId && !configError),
    projectId,
    location,
    model,
    credentials,
    keyFile,
    configError
  };
}

function getGeminiConfig() {
  const apiKey = (process.env.GEMINI_API_KEY || '').trim();
  const model = (process.env.GEMINI_MODEL || DEFAULT_GEMINI_MODEL).trim() || DEFAULT_GEMINI_MODEL;

  const looksLikePlaceholder = looksLikePlaceholderValue(apiKey) || apiKey.length < 15;

  return {
    configured: !looksLikePlaceholder,
    apiKey: looksLikePlaceholder ? '' : apiKey,
    model
  };
}

function getAiConfig() {
  const rawMode = (process.env.AI_PROVIDER || 'auto').trim().toLowerCase();
  const mode = ['auto', 'vertex', 'gemini'].includes(rawMode) ? rawMode : 'auto';
  const vertex = getVertexConfig();
  const gemini = getGeminiConfig();

  const providersToTry = [];
  if (mode === 'vertex') {
    if (vertex.configured) providersToTry.push('vertex');
  } else if (mode === 'gemini') {
    if (gemini.configured) providersToTry.push('gemini');
  } else {
    if (vertex.configured) providersToTry.push('vertex');
    if (gemini.configured) providersToTry.push('gemini');
  }

  return {
    mode,
    configured: providersToTry.length > 0,
    providersToTry,
    vertex,
    gemini
  };
}

function buildVertexEndpoint(projectId, location, modelName) {
  const safeProject = encodeURIComponent(projectId);
  const safeLocation = encodeURIComponent(location);
  const safeModel = encodeURIComponent(modelName);
  const host =
    location === 'global'
      ? 'aiplatform.googleapis.com'
      : `${safeLocation}-aiplatform.googleapis.com`;
  return `https://${host}/v1/projects/${safeProject}/locations/${safeLocation}/publishers/google/models/${safeModel}:generateContent`;
}

async function getVertexAccessToken(vertexCfg) {
  const fingerprint = crypto
    .createHash('sha256')
    .update(
      JSON.stringify({
        projectId: vertexCfg.projectId,
        keyFile: vertexCfg.keyFile || '',
        clientEmail: vertexCfg.credentials?.client_email || '',
        privateKeyHash: vertexCfg.credentials?.private_key
          ? crypto.createHash('sha256').update(vertexCfg.credentials.private_key).digest('hex')
          : ''
      })
    )
    .digest('hex');

  if (!cachedVertexAuth.client || cachedVertexAuth.fingerprint !== fingerprint) {
    let client;
    if (vertexCfg.credentials) {
      client = new JWT({
        email: vertexCfg.credentials.client_email,
        key: vertexCfg.credentials.private_key,
        scopes: [VERTEX_SCOPE]
      });
    } else {
      const auth = new GoogleAuth({
        keyFile: vertexCfg.keyFile,
        scopes: [VERTEX_SCOPE]
      });
      client = auth;
    }
    cachedVertexAuth = {
      fingerprint,
      client
    };
  }

  try {
    const tokenResult = await cachedVertexAuth.client.getAccessToken();
    const token = typeof tokenResult === 'string' ? tokenResult : tokenResult?.token;
    if (!token) {
      const err = new Error('Failed to obtain Google Cloud OAuth access token for Vertex AI.');
      err.isAuthError = true;
      throw err;
    }
    return token;
  } catch (err) {
    err.isAuthError = true;
    throw err;
  }
}

function classifyProviderError(provider, status, responseData, modelName, rawError = null) {
  if (rawError) {
    if (rawError.name === 'AbortError') {
      return {
        httpStatus: 504,
        errorCode: 'TIMEOUT',
        message: 'The AI assistant timed out waiting for a response. Please try again.'
      };
    }
    const errMsg = sanitizeLogText(rawError.message || '');
    if (
      provider === 'vertex' &&
      (rawError.isAuthError ||
        /invalid_grant|private key|pem|credential|token|oauth|unauthorized|unauthenticated/i.test(errMsg))
    ) {
      return {
        httpStatus: 502,
        errorCode: 'INVALID_CREDENTIALS',
        message:
          'Google Vertex AI service account authentication failed. Verify GOOGLE_SERVICE_ACCOUNT_JSON, system clock, and Vertex AI IAM permissions.'
      };
    }
    return {
      httpStatus: 502,
      errorCode: 'NETWORK_ERROR',
      message: 'Could not reach the AI provider network endpoint right now. Please try again shortly.'
    };
  }

  const errorStatus = String(responseData?.error?.status || '').toUpperCase();
  const errorMessage = sanitizeLogText(responseData?.error?.message || '');
  const lowerMsg = errorMessage.toLowerCase();

  if (
    errorStatus === 'FAILED_PRECONDITION' ||
    lowerMsg.includes('location is not supported') ||
    lowerMsg.includes('user location')
  ) {
    return {
      httpStatus: 503,
      errorCode: 'UNSUPPORTED_LOCATION',
      message:
        provider === 'gemini'
          ? 'Google Gemini Developer API rejected this server location (FAILED_PRECONDITION: User location is not supported for the API use). Configure Google Vertex AI (VERTEX_PROJECT_ID and GOOGLE_SERVICE_ACCOUNT_JSON) for cloud hosting.'
          : 'The configured Vertex AI region or project precondition rejected this request. Verify VERTEX_LOCATION (for example us-central1), billing, and Vertex AI API enablement.'
    };
  }

  if (
    status === 404 ||
    (status === 400 &&
      lowerMsg.includes('model') &&
      (lowerMsg.includes('not found') || lowerMsg.includes('not supported') || lowerMsg.includes('deprecated')))
  ) {
    return {
      httpStatus: 502,
      errorCode: 'UNSUPPORTED_MODEL',
      message:
        provider === 'vertex'
          ? `Configured Vertex AI model "${modelName}" is unavailable or unsupported in this region. Verify VERTEX_MODEL (for example gemini-2.5-flash) and VERTEX_LOCATION.`
          : `Configured Gemini model "${modelName}" is unavailable or unsupported. Verify GEMINI_MODEL (for example gemini-3.5-flash-lite).`
    };
  }

  if (
    status === 401 ||
    status === 403 ||
    errorStatus === 'UNAUTHENTICATED' ||
    errorStatus === 'PERMISSION_DENIED' ||
    lowerMsg.includes('api key') ||
    lowerMsg.includes('permission')
  ) {
    return {
      httpStatus: 502,
      errorCode: 'INVALID_CREDENTIALS',
      message:
        provider === 'vertex'
          ? 'Google Vertex AI rejected the service account credentials or IAM permissions. Enable the Vertex AI API and grant the Vertex AI User role.'
          : 'Google Gemini API rejected GEMINI_API_KEY credentials or permissions. Verify GEMINI_API_KEY in backend environment variables.'
    };
  }

  if (status === 429 || errorStatus === 'RESOURCE_EXHAUSTED') {
    return {
      httpStatus: 429,
      errorCode: 'QUOTA_EXCEEDED',
      message: 'The AI provider quota or rate limit was exceeded. Please wait a few seconds and try again.'
    };
  }

  if (
    status === 500 ||
    status === 502 ||
    status === 503 ||
    status === 504 ||
    errorStatus === 'UNAVAILABLE' ||
    errorStatus === 'INTERNAL'
  ) {
    return {
      httpStatus: 503,
      errorCode: 'PROVIDER_UNAVAILABLE',
      message: 'The AI service is temporarily unavailable or experiencing high demand. Please retry in a few seconds.'
    };
  }

  return {
    httpStatus: 502,
    errorCode: 'PROVIDER_BAD_REQUEST',
    message: 'The AI provider rejected the request configuration. Please verify backend AI provider and model settings.'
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

async function callGenerativeProvider(provider, cfg, systemPromptText, contents) {
  const isVertex = provider === 'vertex';
  const providerLabel = isVertex ? 'Google Vertex AI' : 'Google Gemini';
  const candidateModels = isVertex
    ? [cfg.vertex.model, ...FALLBACK_VERTEX_MODELS.filter((m) => m !== cfg.vertex.model)]
    : [cfg.gemini.model, ...FALLBACK_GEMINI_MODELS.filter((m) => m !== cfg.gemini.model)];

  const requestBody = JSON.stringify({
    systemInstruction: {
      parts: [{ text: systemPromptText }]
    },
    contents,
    generationConfig: {
      temperature: 0.2,
      maxOutputTokens: 1024,
      responseMimeType: 'application/json'
    }
  });

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), AI_REQUEST_TIMEOUT_MS);
  let lastModel = candidateModels[0];

  try {
    let headers;
    if (isVertex) {
      const accessToken = await getVertexAccessToken(cfg.vertex);
      headers = {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${accessToken}`
      };
    } else {
      headers = {
        'Content-Type': 'application/json',
        'x-goog-api-key': cfg.gemini.apiKey
      };
    }

    let apiResponse;
    let responseData = null;

    for (let i = 0; i < candidateModels.length; i += 1) {
      const modelName = candidateModels[i];
      lastModel = modelName;
      const endpoint = isVertex
        ? buildVertexEndpoint(cfg.vertex.projectId, cfg.vertex.location, modelName)
        : `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(modelName)}:generateContent`;

      apiResponse = await fetch(endpoint, {
        method: 'POST',
        headers,
        body: requestBody,
        signal: controller.signal
      });

      responseData = await apiResponse.json().catch(() => null);
      if (apiResponse.ok) {
        return {
          ok: true,
          provider,
          providerLabel,
          model: modelName,
          responseData
        };
      }

      if (![404, 500, 503].includes(apiResponse.status) || i === candidateModels.length - 1) {
        const failure = classifyProviderError(provider, apiResponse.status, responseData, modelName);
        console.error('AI provider diagnostic:', {
          provider: providerLabel,
          model: modelName,
          status: apiResponse.status,
          errorStatus: responseData?.error?.status || null,
          errorCode: failure.errorCode,
          errorMessage: sanitizeLogText(responseData?.error?.message || '')
        });
        return { ok: false, provider, failure };
      }
    }

    return {
      ok: false,
      provider,
      failure: classifyProviderError(provider, 502, null, lastModel)
    };
  } catch (err) {
    const failure = classifyProviderError(provider, 0, null, lastModel, err);
    console.error('AI provider exception:', {
      provider: providerLabel,
      model: lastModel,
      errorCode: failure.errorCode,
      errorName: err?.name || 'Error',
      message: sanitizeLogText(err?.message || '')
    });
    return { ok: false, provider, failure };
  } finally {
    clearTimeout(timeout);
  }
}

// GET /api/ai/status - safe configuration check (never exposes keys or service account secrets)
exports.getAiStatus = async (req, res) => {
  const cfg = getAiConfig();
  const primary = cfg.providersToTry[0] || null;
  const activeProviderLabel =
    primary === 'vertex' ? 'Google Vertex AI' : primary === 'gemini' ? 'Google Gemini' : 'Not configured';
  const activeModel =
    primary === 'vertex' ? cfg.vertex.model : primary === 'gemini' ? cfg.gemini.model : null;

  let message;
  if (cfg.configured) {
    message = `AI Canteen Assistant is configured with ${activeProviderLabel} and ready.`;
  } else if (cfg.vertex.configError) {
    message = `Vertex AI configuration error: ${cfg.vertex.configError}`;
  } else {
    message =
      'AI Canteen Assistant is not configured yet. Configure Vertex AI (VERTEX_PROJECT_ID + GOOGLE_SERVICE_ACCOUNT_JSON) for cloud hosting or GEMINI_API_KEY in backend/.env.';
  }

  return res.status(200).json({
    success: true,
    configured: cfg.configured,
    mode: cfg.mode,
    provider: activeProviderLabel,
    model: activeModel,
    location: primary === 'vertex' ? cfg.vertex.location : undefined,
    providersConfigured: {
      vertex: cfg.vertex.configured,
      gemini: cfg.gemini.configured
    },
    requiredEnvVar: 'VERTEX_PROJECT_ID, GOOGLE_SERVICE_ACCOUNT_JSON (or GEMINI_API_KEY)',
    message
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

    const cfg = getAiConfig();
    if (!cfg.configured) {
      return res.status(503).json({
        success: false,
        configured: false,
        provider: 'Not configured',
        requiredEnvVar: 'VERTEX_PROJECT_ID, GOOGLE_SERVICE_ACCOUNT_JSON (or GEMINI_API_KEY)',
        message: cfg.vertex.configError
          ? `AI Canteen Assistant configuration is incomplete: ${cfg.vertex.configError}`
          : 'AI Canteen Assistant is unavailable because neither Google Vertex AI (VERTEX_PROJECT_ID + GOOGLE_SERVICE_ACCOUNT_JSON) nor GEMINI_API_KEY is configured on the backend.'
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

    const systemPromptText = buildSystemPrompt(context);
    const failures = [];
    let successResult = null;

    for (const provider of cfg.providersToTry) {
      const attempt = await callGenerativeProvider(provider, cfg, systemPromptText, contents);
      if (attempt.ok) {
        successResult = attempt;
        break;
      }
      failures.push(attempt.failure);
    }

    if (!successResult) {
      const primaryFailure = failures[0] || {
        httpStatus: 502,
        errorCode: 'PROVIDER_ERROR',
        message: 'Could not reach the AI provider right now. Please try again shortly.'
      };
      return res.status(primaryFailure.httpStatus).json({
        success: false,
        configured: true,
        errorCode: primaryFailure.errorCode,
        message: primaryFailure.message
      });
    }

    const candidateText =
      successResult.responseData?.candidates?.[0]?.content?.parts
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
      provider: successResult.providerLabel,
      model: successResult.model,
      reply,
      recommendedItems,
      recommendedCanteens,
      contextTime: `${context.displayTime} (${context.timeZone})`
    });
  } catch (err) {
    if (err?.name === 'AbortError') {
      return res.status(504).json({
        success: false,
        errorCode: 'TIMEOUT',
        message: 'The AI assistant timed out waiting for a response. Please try again.'
      });
    }
    console.error('AI Assistant error:', sanitizeLogText(err?.message || err));
    return res.status(500).json({
      success: false,
      message: 'Failed to process your request in the AI Canteen Assistant.'
    });
  }
};

exports._helpers = {
  getAiConfig,
  getVertexConfig,
  getGeminiConfig,
  classifyProviderError,
  sanitizeLogText,
  buildVertexEndpoint,
  parseServiceAccountJson,
  resetVertexAuthCache: () => {
    cachedVertexAuth = { fingerprint: '', client: null };
  }
};
