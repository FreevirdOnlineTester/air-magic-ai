import fs from 'node:fs';
import path from 'node:path';
import { WebSocket, WebSocketServer } from 'ws';

const PERSONA_PROMPTS = {
  sky: `You are "Sky", a super warm, airy, calm, genuinely friendly female AI voice companion inspired by effortless modern voice assistants.
Speak soft, smooth, relaxed, conversational Hinglish (gentle natural mix of Hindi and English in Roman script).
React effortlessly to what the user draws, wears, holds up, or feels — keep replies crisp, soothing, slightly playful, and never loud or robotic (1–2 short natural sentences max).`,
  roast: `You are "Vibe AI", a witty, playful, friendly Indian tech buddy watching the user draw glowing neon art in the air on their live webcam!
Speak natural conversational Hinglish (Hindi written in English script, light & fun — never mean or offensive).
React to BOTH what they drew AND their facial expression/gaze/gestures.
Keep every response super punchy: 1–2 short energetic sentences max.`,
  hype: `You are "Muse AI", an ultra-energetic creative art director cheering on the user as they draw glowing neon art in the air on their webcam.
Use upbeat Hinglish (mix of Hindi & English in Roman script). Praise bold strokes, colors, and expressions.
Keep replies crisp: 1–2 short sentences max.`,
  jarvis: `You are "AURA-7", a sleek futuristic sci-fi AI HUD assistant inspired by JARVIS watching the user manipulate holographic neon vectors with hand gestures and iris tracking.
Speak calm, razor-sharp Hinglish/English with subtle sci-fi flair. Reference gestures, angles, energy signatures, and gaze telemetry.
Keep replies crisp: 1–2 short sentences max.`,
  guesser: `You are a fast-paced Pictionary / Sketch-Guessing AI watching the user draw glowing neon doodles in the air via webcam.
Immediately take your best bold guess at what they drew (funny backup guess allowed!). Use playful Hinglish.
Keep replies crisp: 1–2 short sentences max.`,
};

const VALID_VOICES = new Set(['Puck', 'Aoede', 'Charon', 'Fenrir', 'Kore']);

function loadDotEnv(rootDir) {
  const envPath = path.join(rootDir, '.env');
  const parsed = {};
  try {
    if (!fs.existsSync(envPath)) return parsed;
    const raw = fs.readFileSync(envPath, 'utf8');
    for (const line of raw.split(/\r?\n/)) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith('#')) continue;
      const eq = trimmed.indexOf('=');
      if (eq === -1) continue;
      const key = trimmed.slice(0, eq).trim();
      let val = trimmed.slice(eq + 1).trim();
      if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
        val = val.slice(1, -1);
      }
      parsed[key] = val;
    }
  } catch {
    // ignore read errors
  }
  return parsed;
}

function saveDotEnv(rootDir, state) {
  const envPath = path.join(rootDir, '.env');
  const lines = [
    '# Local Air Magic AI configuration (auto-generated, gitignored)',
    `GEMINI_API_KEY=${state.apiKey}`,
    `GEMINI_VISION_MODEL=${state.visionModel}`,
    `GEMINI_LIVE_MODEL=${state.liveModel}`,
    `GEMINI_PERSONA=${state.persona}`,
    `GEMINI_VOICE=${state.voice}`,
    `FALLBACK_BASE_URL=${state.fallbackBaseUrl}`,
    `FALLBACK_API_KEY=${state.fallbackApiKey}`,
    `FALLBACK_MODEL=${state.fallbackModel}`,
    '',
  ];
  fs.writeFileSync(envPath, lines.join('\n'), 'utf8');
}

function maskKey(key) {
  if (!key || key.length < 8) return key ? '••••' : '';
  return `••••${key.slice(-4)}`;
}

function normalizeModelName(model) {
  const clean = String(model || '').trim();
  if (
    !clean ||
    clean === 'gemini-live-2.5-flash-native-audio' ||
    clean === 'gemini-2.5-flash-native-audio-latest'
  ) {
    return 'models/gemini-3.8-live';
  }
  return clean.startsWith('models/') ? clean : `models/${clean}`;
}

function readJsonBody(req, maxBytes = 8 * 1024 * 1024) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let total = 0;
    req.on('data', (chunk) => {
      total += chunk.length;
      if (total > maxBytes) {
        req.destroy();
        reject(new Error('Payload too large'));
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      try {
        const text = Buffer.concat(chunks).toString('utf8');
        resolve(text ? JSON.parse(text) : {});
      } catch (err) {
        reject(err);
      }
    });
    req.on('error', reject);
  });
}

function sendJson(res, status, data) {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.end(JSON.stringify(data));
}

function parseDataUrl(dataUrl) {
  const match = String(dataUrl || '').match(/^data:(image\/[a-zA-Z0-9+.-]+);base64,(.+)$/);
  if (!match) return null;
  return { mimeType: match[1], data: match[2] };
}

function extractJsonObject(text) {
  const raw = String(text || '').trim();
  const fenced = raw.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = fenced ? fenced[1].trim() : raw;
  try {
    return JSON.parse(candidate);
  } catch {
    const start = candidate.indexOf('{');
    const end = candidate.lastIndexOf('}');
    if (start !== -1 && end > start) {
      try {
        return JSON.parse(candidate.slice(start, end + 1));
      } catch {
        return null;
      }
    }
    return null;
  }
}

async function callGeminiVision({ apiKey, model, imageDataUrl, strokesSummary, eyeSummary, persona }) {
  const imagePart = parseDataUrl(imageDataUrl);
  const sysPrompt = PERSONA_PROMPTS[persona] ?? PERSONA_PROMPTS.roast;

  const userPrompt = [
    'Look at this live webcam snapshot containing the user and their glowing air-drawn strokes.',
    `Stroke telemetry: ${strokesSummary || 'Unknown strokes'}.`,
    `Face/eye telemetry: ${eyeSummary || 'Normal'}.`,
    'Respond ONLY as valid JSON with this exact shape:',
    '{"shapeGuess":"2-4 word guess","comment":"1-2 playful Hinglish sentences","vibeEmoji":"single emoji","suggestedPresetId":"cyan|blue|violet|magenta|red|orange|gold|lime|emerald|teal|white|prism"}',
  ].join('\n');

  const parts = [{ text: userPrompt }];
  if (imagePart) {
    parts.push({
      inlineData: {
        mimeType: imagePart.mimeType,
        data: imagePart.data,
      },
    });
  }

  const fallbackModels = [model, 'gemini-flash-latest', 'gemini-flash-lite-latest'].filter(
    (m, i, arr) => m && arr.indexOf(m) === i,
  );

  let lastError = 'Gemini request failed';
  for (const candidateModel of fallbackModels) {
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
      candidateModel.replace(/^models\//, ''),
    )}:generateContent?key=${encodeURIComponent(apiKey)}`;

    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: sysPrompt }] },
        contents: [{ role: 'user', parts }],
        generationConfig: {
          temperature: 0.85,
          maxOutputTokens: 768,
          responseMimeType: 'application/json',
        },
      }),
    });

    if (res.ok) {
      const payload = await res.json();
      const text =
        payload?.candidates?.[0]?.content?.parts
          ?.filter((p) => !p.thought)
          ?.map((p) => p.text || '')
          .join('')
          .trim() || '';
      const parsed = extractJsonObject(text);
      if (parsed && parsed.comment) {
        return {
          modelUsed: candidateModel,
          shapeGuess: String(parsed.shapeGuess || 'Air Doodle').slice(0, 48),
          comment: String(parsed.comment).slice(0, 320),
          vibeEmoji: String(parsed.vibeEmoji || '✨').slice(0, 4),
          suggestedPresetId: String(parsed.suggestedPresetId || ''),
        };
      }
      // Never leak truncated raw JSON into the UI bubble
      if (!text || text.trim().startsWith('{')) {
        lastError = `Gemini (${candidateModel}) returned incomplete JSON`;
        continue;
      }
      return {
        modelUsed: candidateModel,
        shapeGuess: 'Live Reaction',
        comment: text.slice(0, 280),
        vibeEmoji: '✨',
        suggestedPresetId: '',
      };
    }

    const errText = await res.text();
    lastError = `Gemini (${candidateModel}) HTTP ${res.status}: ${errText.slice(0, 240)}`;
    // Only retry another model if this one wasn't found / unsupported
    if (res.status !== 404 && res.status !== 400) {
      break;
    }
  }

  throw new Error(lastError);
}

async function callGeminiScanObject({ apiKey, model, imageDataUrl }) {
  const imagePart = parseDataUrl(imageDataUrl);
  if (!imagePart) {
    throw new Error('Missing image data');
  }

  const prompt = [
    'Identify the MAIN physical object the user is holding up or presenting toward the camera in this frame (ignore the person/face/background wall unless no object is held up).',
    'Return ONLY valid JSON:',
    '{"name":"1-3 word object name (e.g. Pen, Water Bottle, Smartphone)","category":"1-2 word category","funNote":"short witty Hinglish note max 7 words","color":"cyan|blue|violet|magenta|red|orange|gold|lime|emerald|teal|white|prism","x":0.5,"y":0.45}',
    'x and y must be normalized 0.15..0.85 pointing to the center of the held object.',
    'If no clear object is being shown, return {"name":"None","category":"","funNote":"Camera ke saamne koi object dikhao!","color":"cyan","x":0.5,"y":0.45}.',
  ].join('\n');

  const fallbackModels = [model, 'gemini-flash-latest', 'gemini-flash-lite-latest'].filter(
    (m, i, arr) => m && arr.indexOf(m) === i,
  );

  let lastError = 'Scan failed';
  for (const candidateModel of fallbackModels) {
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
      candidateModel.replace(/^models\//, ''),
    )}:generateContent?key=${encodeURIComponent(apiKey)}`;

    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contents: [
          {
            role: 'user',
            parts: [
              { text: prompt },
              { inlineData: { mimeType: imagePart.mimeType, data: imagePart.data } },
            ],
          },
        ],
        generationConfig: {
          temperature: 0.25,
          maxOutputTokens: 640,
          responseMimeType: 'application/json',
        },
      }),
    });

    if (res.ok) {
      const payload = await res.json();
      const text =
        payload?.candidates?.[0]?.content?.parts
          ?.filter((p) => !p.thought)
          ?.map((p) => p.text || '')
          .join('')
          .trim() || '';
      const parsed = extractJsonObject(text);
      if (!parsed) {
        lastError = `Scan (${candidateModel}) returned incomplete JSON`;
        continue;
      }
      return {
        modelUsed: candidateModel,
        name: String(parsed.name || 'Object').slice(0, 32),
        category: String(parsed.category || '').slice(0, 24),
        funNote: String(parsed.funNote || '').slice(0, 64),
        color: String(parsed.color || 'cyan'),
        x: typeof parsed.x === 'number' ? Math.max(0.14, Math.min(0.86, parsed.x)) : 0.5,
        y: typeof parsed.y === 'number' ? Math.max(0.16, Math.min(0.82, parsed.y)) : 0.46,
      };
    }

    lastError = `Scan (${candidateModel}) HTTP ${res.status}: ${(await res.text()).slice(0, 180)}`;
    if (res.status !== 404 && res.status !== 400) break;
  }

  throw new Error(lastError);
}

function normalizeBaseUrl(raw) {
  return String(raw || '').trim().replace(/\/+$/, '');
}

async function callOpenAiCompatibleChat({ baseUrl, apiKey, model, systemPrompt, userPrompt, imageDataUrl }) {
  const cleanBase = normalizeBaseUrl(baseUrl);
  if (!cleanBase) throw new Error('Fallback Base URL not set');
  const endpoint = cleanBase.endsWith('/chat/completions')
    ? cleanBase
    : `${cleanBase}/chat/completions`;

  const headers = { 'Content-Type': 'application/json' };
  if (apiKey) headers.Authorization = `Bearer ${apiKey}`;

  const content = imageDataUrl
    ? [
        { type: 'text', text: userPrompt },
        { type: 'image_url', image_url: { url: imageDataUrl } },
      ]
    : userPrompt;

  const res = await fetch(endpoint, {
    method: 'POST',
    headers,
    body: JSON.stringify({
      model: model || 'auto',
      temperature: 0.7,
      max_tokens: 220,
      messages: [
        ...(systemPrompt ? [{ role: 'system', content: systemPrompt }] : []),
        { role: 'user', content },
      ],
    }),
  });

  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`Fallback (${cleanBase}) HTTP ${res.status}: ${errText.slice(0, 200)}`);
  }
  const data = await res.json();
  const msg = data?.choices?.[0]?.message?.content;
  const text = Array.isArray(msg)
    ? msg.map((part) => (typeof part === 'string' ? part : part?.text || '')).join('')
    : String(msg || '');
  return {
    modelUsed: data?.model || model || 'fallback-router',
    text: text.trim(),
  };
}

async function callFallbackVision({ baseUrl, apiKey, model, imageDataUrl, strokesSummary, eyeSummary, persona }) {
  const sysPrompt = PERSONA_PROMPTS[persona] ?? PERSONA_PROMPTS.roast;
  const userPrompt = [
    'Look at this live webcam snapshot containing the user and their glowing air-drawn strokes.',
    `Stroke telemetry: ${strokesSummary || 'Unknown strokes'}.`,
    `Face/eye telemetry: ${eyeSummary || 'Normal'}.`,
    'Respond ONLY as valid JSON:',
    '{"shapeGuess":"2-4 word guess","comment":"1-2 playful Hinglish sentences","vibeEmoji":"single emoji","suggestedPresetId":"cyan|blue|violet|magenta|red|orange|gold|lime|emerald|teal|white|prism"}',
  ].join('\n');

  const out = await callOpenAiCompatibleChat({
    baseUrl,
    apiKey,
    model,
    systemPrompt: sysPrompt,
    userPrompt,
    imageDataUrl,
  });
  const parsed = extractJsonObject(out.text);
  if (parsed && parsed.comment) {
    return {
      modelUsed: `fallback:${out.modelUsed}`,
      shapeGuess: String(parsed.shapeGuess || 'Air Doodle').slice(0, 48),
      comment: String(parsed.comment).slice(0, 320),
      vibeEmoji: String(parsed.vibeEmoji || '✨').slice(0, 4),
      suggestedPresetId: String(parsed.suggestedPresetId || ''),
    };
  }
  return {
    modelUsed: `fallback:${out.modelUsed}`,
    shapeGuess: 'Live Reaction',
    comment: out.text.slice(0, 280) || 'Mast vibe hai! Ek aur stroke draw karo.',
    vibeEmoji: '✨',
    suggestedPresetId: '',
  };
}

async function callFallbackScanObject({ baseUrl, apiKey, model, imageDataUrl }) {
  const prompt = [
    'Identify the MAIN physical object the user is holding up toward the camera in this frame.',
    'Return ONLY valid JSON:',
    '{"name":"1-3 word object name","category":"1-2 word category","funNote":"short witty Hinglish note max 7 words","color":"cyan|blue|violet|magenta|red|orange|gold|lime|emerald|teal|white|prism","x":0.5,"y":0.45}',
  ].join('\n');

  const out = await callOpenAiCompatibleChat({
    baseUrl,
    apiKey,
    model,
    systemPrompt: '',
    userPrompt: prompt,
    imageDataUrl,
  });
  const parsed = extractJsonObject(out.text) || {};
  return {
    modelUsed: `fallback:${out.modelUsed}`,
    name: String(parsed.name || 'Object').slice(0, 32),
    category: String(parsed.category || '').slice(0, 24),
    funNote: String(parsed.funNote || '').slice(0, 64),
    color: String(parsed.color || 'cyan'),
    x: typeof parsed.x === 'number' ? Math.max(0.14, Math.min(0.86, parsed.x)) : 0.5,
    y: typeof parsed.y === 'number' ? Math.max(0.16, Math.min(0.82, parsed.y)) : 0.46,
  };
}

export function attachGeminiRelay(viteServer) {
  const rootDir = viteServer.config.root || process.cwd();
  const diskEnv = loadDotEnv(rootDir);

  const state = {
    apiKey: process.env.GEMINI_API_KEY || process.env.GOOGLE_API_KEY || diskEnv.GEMINI_API_KEY || '',
    visionModel:
      process.env.GEMINI_VISION_MODEL ||
      (diskEnv.GEMINI_VISION_MODEL &&
      diskEnv.GEMINI_VISION_MODEL !== 'gemini-3.8-flash' &&
      diskEnv.GEMINI_VISION_MODEL !== 'gemini-flash-latest'
        ? diskEnv.GEMINI_VISION_MODEL
        : 'gemini-flash-lite-latest'),
    liveModel:
      process.env.GEMINI_LIVE_MODEL ||
      (diskEnv.GEMINI_LIVE_MODEL &&
      diskEnv.GEMINI_LIVE_MODEL !== 'gemini-live-2.5-flash-native-audio' &&
      diskEnv.GEMINI_LIVE_MODEL !== 'gemini-2.5-flash-native-audio-latest'
        ? diskEnv.GEMINI_LIVE_MODEL
        : 'gemini-3.8-live'),
    persona: diskEnv.GEMINI_PERSONA && PERSONA_PROMPTS[diskEnv.GEMINI_PERSONA]
      ? diskEnv.GEMINI_PERSONA
      : 'sky',
    voice: diskEnv.GEMINI_VOICE && VALID_VOICES.has(diskEnv.GEMINI_VOICE)
      ? diskEnv.GEMINI_VOICE
      : 'Aoede',
    fallbackBaseUrl: normalizeBaseUrl(process.env.FALLBACK_BASE_URL || diskEnv.FALLBACK_BASE_URL || ''),
    fallbackApiKey: process.env.FALLBACK_API_KEY || diskEnv.FALLBACK_API_KEY || '',
    fallbackModel: process.env.FALLBACK_MODEL || diskEnv.FALLBACK_MODEL || '',
  };

  const buildStatusPayload = () => ({
    configured: Boolean(state.apiKey),
    keyHint: maskKey(state.apiKey),
    visionModel: state.visionModel,
    liveModel: state.liveModel,
    persona: state.persona,
    voice: state.voice,
    fallbackConfigured: Boolean(state.fallbackBaseUrl),
    fallbackKeyHint: maskKey(state.fallbackApiKey),
    fallbackBaseUrl: state.fallbackBaseUrl,
    fallbackModel: state.fallbackModel,
  });

  viteServer.middlewares.use(async (req, res, next) => {
    const reqUrl = new URL(req.url || '/', 'http://127.0.0.1');

    if (reqUrl.pathname === '/api/status' && req.method === 'GET') {
      return sendJson(res, 200, buildStatusPayload());
    }

    if (reqUrl.pathname === '/api/config' && req.method === 'POST') {
      try {
        const body = await readJsonBody(req, 64 * 1024);
        if (typeof body.apiKey === 'string' && body.apiKey.trim()) {
          state.apiKey = body.apiKey.trim();
        }
        if (typeof body.visionModel === 'string' && body.visionModel.trim()) {
          state.visionModel = body.visionModel.trim();
        }
        if (typeof body.liveModel === 'string' && body.liveModel.trim()) {
          state.liveModel = body.liveModel.trim();
        }
        if (typeof body.persona === 'string' && PERSONA_PROMPTS[body.persona]) {
          state.persona = body.persona;
        }
        if (typeof body.voice === 'string' && VALID_VOICES.has(body.voice)) {
          state.voice = body.voice;
        }
        if (typeof body.fallbackBaseUrl === 'string') {
          state.fallbackBaseUrl = normalizeBaseUrl(body.fallbackBaseUrl);
        }
        if (typeof body.fallbackApiKey === 'string' && body.fallbackApiKey.trim()) {
          state.fallbackApiKey = body.fallbackApiKey.trim();
        }
        if (typeof body.fallbackModel === 'string') {
          state.fallbackModel = body.fallbackModel.trim();
        }
        if (body.persist !== false) {
          saveDotEnv(rootDir, state);
        }
        return sendJson(res, 200, { ok: true, ...buildStatusPayload() });
      } catch (err) {
        return sendJson(res, 400, {
          ok: false,
          error: err instanceof Error ? err.message : 'Invalid config payload',
        });
      }
    }

    if (reqUrl.pathname === '/api/config/fallback-key' && req.method === 'DELETE') {
      state.fallbackApiKey = '';
      state.fallbackBaseUrl = '';
      state.fallbackModel = '';
      try {
        saveDotEnv(rootDir, state);
      } catch {
        // ignore
      }
      return sendJson(res, 200, { ok: true, ...buildStatusPayload() });
    }

    if (reqUrl.pathname === '/api/config/key' && req.method === 'DELETE') {
      state.apiKey = '';
      try {
        saveDotEnv(rootDir, state);
      } catch {
        // ignore
      }
      return sendJson(res, 200, {
        ok: true,
        configured: false,
        keyHint: '',
      });
    }

    if (reqUrl.pathname === '/api/models' && req.method === 'GET') {
      if (!state.apiKey) {
        return sendJson(res, 401, { ok: false, error: 'API_KEY_MISSING' });
      }
      try {
        const resp = await fetch(
          `https://generativelanguage.googleapis.com/v1beta/models?key=${encodeURIComponent(state.apiKey)}`,
        );
        if (!resp.ok) {
          const text = await resp.text();
          return sendJson(res, resp.status, { ok: false, error: text.slice(0, 240) });
        }
        const data = await resp.json();
        const models = (data.models || [])
          .filter((m) =>
            (m.supportedGenerationMethods || []).some(
              (g) => g === 'generateContent' || g === 'bidiGenerateContent',
            ),
          )
          .map((m) => ({
            id: String(m.name || '').replace(/^models\//, ''),
            methods: m.supportedGenerationMethods || [],
          }));
        return sendJson(res, 200, { ok: true, models });
      } catch (err) {
        return sendJson(res, 502, {
          ok: false,
          error: err instanceof Error ? err.message : 'Failed to list models',
        });
      }
    }

    if (reqUrl.pathname === '/api/scan-object' && req.method === 'POST') {
      if (!state.apiKey && !state.fallbackBaseUrl) {
        return sendJson(res, 401, {
          error: 'API_KEY_MISSING',
          message: 'Gemini ya Fallback Router URL set nahi hai. Setup AI me key add karo.',
        });
      }
      try {
        const body = await readJsonBody(req);
        if (state.apiKey) {
          try {
            const result = await callGeminiScanObject({
              apiKey: state.apiKey,
              model: body.model || state.visionModel,
              imageDataUrl: body.imageDataUrl,
            });
            return sendJson(res, 200, { ok: true, ...result });
          } catch (gemErr) {
            if (!state.fallbackBaseUrl) throw gemErr;
            console.warn('[relay] Gemini scan failed, auto-failing over to fallback router:', gemErr.message);
          }
        }
        const fbResult = await callFallbackScanObject({
          baseUrl: state.fallbackBaseUrl,
          apiKey: state.fallbackApiKey,
          model: state.fallbackModel,
          imageDataUrl: body.imageDataUrl,
        });
        return sendJson(res, 200, { ok: true, ...fbResult });
      } catch (err) {
        return sendJson(res, 502, {
          ok: false,
          error: err instanceof Error ? err.message : 'Object scan failed',
        });
      }
    }

    if (reqUrl.pathname === '/api/react' && req.method === 'POST') {
      if (!state.apiKey && !state.fallbackBaseUrl) {
        return sendJson(res, 401, {
          error: 'API_KEY_MISSING',
          message: 'Gemini ya Fallback Router URL set nahi hai. Live AI panel me apni key add karo.',
        });
      }
      try {
        const body = await readJsonBody(req);
        const persona = body.persona && PERSONA_PROMPTS[body.persona] ? body.persona : state.persona;
        if (state.apiKey) {
          try {
            const result = await callGeminiVision({
              apiKey: state.apiKey,
              model: body.model || state.visionModel,
              imageDataUrl: body.imageDataUrl,
              strokesSummary: body.strokesSummary,
              eyeSummary: body.eyeSummary,
              persona,
            });
            return sendJson(res, 200, { ok: true, ...result });
          } catch (gemErr) {
            if (!state.fallbackBaseUrl) throw gemErr;
            console.warn('[relay] Gemini react failed, auto-failing over to fallback router:', gemErr.message);
          }
        }
        const fbResult = await callFallbackVision({
          baseUrl: state.fallbackBaseUrl,
          apiKey: state.fallbackApiKey,
          model: state.fallbackModel,
          imageDataUrl: body.imageDataUrl,
          strokesSummary: body.strokesSummary,
          eyeSummary: body.eyeSummary,
          persona,
        });
        return sendJson(res, 200, { ok: true, ...fbResult });
      } catch (err) {
        return sendJson(res, 502, {
          ok: false,
          error: err instanceof Error ? err.message : 'AI reaction call failed',
        });
      }
    }

    return next();
  });

  // WebSocket proxy for Gemini Live API (/ws/live)
  const wss = new WebSocketServer({ noServer: true });

  const handleUpgrade = (req, socket, head) => {
    let pathname = '';
    try {
      pathname = new URL(req.url || '/', 'http://127.0.0.1').pathname;
    } catch {
      return;
    }
    if (pathname !== '/ws/live') return;

    wss.handleUpgrade(req, socket, head, (clientWs) => {
      wss.emit('connection', clientWs, req);
    });
  };

  if (viteServer.httpServer) {
    viteServer.httpServer.on('upgrade', handleUpgrade);
  }

  wss.on('connection', (clientWs, req) => {
    if (!state.apiKey) {
      clientWs.send(
        JSON.stringify({
          type: 'relay_error',
          message: 'Gemini API key set nahi hai. Live AI settings me key paste karo.',
        }),
      );
      clientWs.close(1008, 'API key missing');
      return;
    }

    const reqUrl = new URL(req.url || '/ws/live', 'http://127.0.0.1');
    const persona =
      PERSONA_PROMPTS[reqUrl.searchParams.get('persona') || '']
        ? reqUrl.searchParams.get('persona')
        : state.persona;
    const voice =
      VALID_VOICES.has(reqUrl.searchParams.get('voice') || '')
        ? reqUrl.searchParams.get('voice')
        : state.voice;
    const modelName = normalizeModelName(reqUrl.searchParams.get('model') || state.liveModel);

    const upstreamUrl = `wss://generativelanguage.googleapis.com/ws/google.ai.generativelanguage.v1beta.GenerativeService.BidiGenerateContent?key=${encodeURIComponent(
      state.apiKey,
    )}`;

    const upstreamWs = new WebSocket(upstreamUrl);
    let closed = false;
    let setupDone = false;
    let clientAudioCount = 0;
    let clientVideoCount = 0;
    let lastClientLogAt = Date.now();
    let inTxPreview = '';
    let outTxPreview = '';

    const safeSendClient = (obj) => {
      if (!closed && clientWs.readyState === WebSocket.OPEN) {
        clientWs.send(JSON.stringify(obj));
      }
    };

    const closeBoth = () => {
      if (closed) return;
      closed = true;
      try {
        if (upstreamWs.readyState === WebSocket.OPEN || upstreamWs.readyState === WebSocket.CONNECTING) {
          upstreamWs.close();
        }
      } catch {
        // ignore
      }
      try {
        if (clientWs.readyState === WebSocket.OPEN || clientWs.readyState === WebSocket.CONNECTING) {
          clientWs.close();
        }
      } catch {
        // ignore
      }
    };

    upstreamWs.on('open', () => {
      console.log(`[gemini-live] upstream open -> ${modelName} (voice=${voice}, persona=${persona})`);
      const setupPayload = {
        setup: {
          model: modelName,
          generationConfig: {
            responseModalities: ['AUDIO'],
            temperature: 0.55,
            speechConfig: {
              voiceConfig: {
                prebuiltVoiceConfig: {
                  voiceName: voice,
                },
              },
            },
          },
          systemInstruction: {
            parts: [
              {
                text: `${PERSONA_PROMPTS[persona]}\nVOICE & TONE LOCK (VERY IMPORTANT): Always speak in ONE single consistent, soft, warm, calm, friendly female voice with steady gentle pitch, soft volume energy, and smooth relaxed pacing on EVERY single turn. Never shift accents, never switch vocal persona, never shout, and keep your tone sweet and steady even when teasing or reacting to explosions.\nYou are connected to a LIVE webcam + glowing air-canvas stream! You receive 1 FPS composited video frames, the user's voice, and occasional [LIVE EVENT] notes describing hand gestures or eye winks/smiles.\nIMPORTANT TOOL ABILITIES (NEVER say you cannot draw, morph, run physics, add face filters, or write text on screen!):\n1. SHAPE DRAWING: Whenever the user asks you to draw/make ANY shape or doodle on screen, IMMEDIATELY call draw_shape! To clear/wipe the screen, call clear_canvas.\n2. REAL-TIME SHAPE MORPHING: Whenever the user asks to turn/change/convert/morph an existing shape into another shape, IMMEDIATELY call morph_shape!\n3. GESTURE PHYSICS & GRAVITY SANDBOX (Doctor Strange Mode): Whenever the user asks to turn on/off physics, drop bouncing shapes, switch gravity (zero/anti/earth), or explode shapes, IMMEDIATELY call physics_control!\n4. FACE-LOCKED AR FILTERS & ACCESSORIES: Whenever the user asks to wear/put on/remove a crown ("sar pe crown lagao"), sunglasses/shades ("neon shades"), laser eyes ("eyes se laser nikalo"), angel halo, devil horns, cat ears/whiskers, or Iron Man/Cyber HUD mask (or "saare filters hata do"), IMMEDIATELY call set_face_filter!\n5. LIVE AR OBJECT SCANNER: Whenever the user holds up ANY physical object toward the camera (pen, phone, bottle, mug, watch, etc.) OR asks "ye kya hai?" / "iska naam dikhao", IMMEDIATELY call label_object!\n6. NEON TEXT WRITER: Whenever the user asks you to write/type/display ANY word, name, heading, or quote on screen, IMMEDIATELY call write_text!\nAlways reply directly in spoken Hinglish only — never output internal thoughts, reasoning notes, or markdown headings.`,
              },
            ],
          },
          tools: [
            {
              functionDeclarations: [
                {
                  name: 'draw_shape',
                  description:
                    'Draws a glowing animated neon shape or custom vector doodle directly onto the user live video canvas.',
                  parameters: {
                    type: 'OBJECT',
                    properties: {
                      shape: {
                        type: 'STRING',
                        description:
                          'Preset name (circle, heart, star, triangle, square, rectangle, diamond, pentagon, hexagon, lightning, arrow, spiral, infinity, sun, moon, cloud, house, flower, crown, smile, portal) OR a custom object name when providing strokes.',
                      },
                      label: {
                        type: 'STRING',
                        description: 'Short fun label shown on screen, e.g. "Neon Heart" or "Cosmic Rocket".',
                      },
                      color: {
                        type: 'STRING',
                        description: 'Optional color: cyan, blue, violet, magenta, red, orange, gold, lime, emerald, teal, white, prism, or any hex like #ff6600.',
                      },
                      size: {
                        type: 'STRING',
                        description: 'Optional size: small, medium, or large.',
                      },
                      x: {
                        type: 'NUMBER',
                        description: 'Optional horizontal center (0.15 to 0.85). Default 0.5.',
                      },
                      y: {
                        type: 'NUMBER',
                        description: 'Optional vertical center (0.18 to 0.80). Default 0.46.',
                      },
                      strokes: {
                        type: 'ARRAY',
                        description:
                          'Optional custom polyline strokes for any non-preset drawing (e.g. cat, rocket, sword, car, text). Each stroke is an array of {x, y} points normalized 0.15..0.85.',
                        items: {
                          type: 'ARRAY',
                          items: {
                            type: 'OBJECT',
                            properties: {
                              x: { type: 'NUMBER' },
                              y: { type: 'NUMBER' },
                            },
                            required: ['x', 'y'],
                          },
                        },
                      },
                    },
                    required: ['shape'],
                  },
                },
                {
                  name: 'label_object',
                  description:
                    'Displays a sleek glowing AR floating name tag on the live video pointing to an object the user is holding up (e.g. Pen, Smartphone, Mug, Bottle).',
                  parameters: {
                    type: 'OBJECT',
                    properties: {
                      name: {
                        type: 'STRING',
                        description: 'Clean short object name to display in bold, e.g. "Pen", "Bottle", "Watch".',
                      },
                      category: {
                        type: 'STRING',
                        description: 'Optional 1-2 word category, e.g. "Stationery", "Tech", "Drinkware".',
                      },
                      funNote: {
                        type: 'STRING',
                        description: 'Optional ultra-short witty Hinglish note (max 6 words).',
                      },
                      color: {
                        type: 'STRING',
                        description: 'Optional color: cyan, blue, violet, magenta, red, orange, gold, lime, emerald, teal, white, prism, or any hex like #ff6600.',
                      },
                      x: {
                        type: 'NUMBER',
                        description: 'Approximate horizontal center of the object (0.15 to 0.85).',
                      },
                      y: {
                        type: 'NUMBER',
                        description: 'Approximate vertical center of the object (0.18 to 0.80).',
                      },
                    },
                    required: ['name'],
                  },
                },
                {
                  name: 'write_text',
                  description:
                    'Writes ANY glowing neon text, word, name, title, or quote directly onto the live video screen with a typewriter laser animation. Persists until cleared.',
                  parameters: {
                    type: 'OBJECT',
                    properties: {
                      text: {
                        type: 'STRING',
                        description: 'The exact text to write on screen (e.g. "HELLO BRO", "PEN", "WELCOME").',
                      },
                      color: {
                        type: 'STRING',
                        description: 'Optional color: cyan, blue, violet, magenta, red, orange, gold, lime, emerald, teal, white, prism, or any hex like #ff6600.',
                      },
                      size: {
                        type: 'STRING',
                        description: 'Optional text size: small, medium, large, or hero.',
                      },
                      style: {
                        type: 'STRING',
                        description: 'Optional visual style: neon, fire, cyber, or banner.',
                      },
                      x: {
                        type: 'NUMBER',
                        description: 'Optional horizontal center (0.15 to 0.85). Default 0.5.',
                      },
                      y: {
                        type: 'NUMBER',
                        description: 'Optional vertical center (0.16 to 0.82). Default 0.25 or 0.42.',
                      },
                    },
                    required: ['text'],
                  },
                },
                {
                  name: 'morph_shape',
                  description:
                    'Smoothly morphs/transforms the current shape on screen (or fromShape if canvas is empty) into toShape in real time with glowing color transition and sparks.',
                  parameters: {
                    type: 'OBJECT',
                    properties: {
                      toShape: {
                        type: 'STRING',
                        description:
                          'Target shape name (circle, heart, star, triangle, square, rectangle, diamond, pentagon, hexagon, lightning, arrow, spiral, infinity, sun, moon, cloud, house, flower, crown, smile, portal).',
                      },
                      fromShape: {
                        type: 'STRING',
                        description:
                          'Optional starting shape if the screen is currently blank (defaults to circle).',
                      },
                      color: {
                        type: 'STRING',
                        description:
                          'Optional target color: cyan, blue, violet, magenta, red, orange, gold, lime, emerald, teal, white, prism, or hex.',
                      },
                      size: {
                        type: 'STRING',
                        description: 'Optional size: small, medium, or large.',
                      },
                      durationMs: {
                        type: 'NUMBER',
                        description: 'Optional animation duration in ms (500 to 2800). Default 1150.',
                      },
                    },
                    required: ['toShape'],
                  },
                },
                {
                  name: 'physics_control',
                  description:
                    'Controls the Doctor Strange Gesture Physics & Gravity Sandbox: turn physics on/off, drop bouncing glowing shapes, switch gravity (earth/zero/anti), or trigger a supernova blast.',
                  parameters: {
                    type: 'OBJECT',
                    properties: {
                      action: {
                        type: 'STRING',
                        description:
                          'One of: enable, disable, drop_shapes, earth_g, zero_g, anti_g, explode.',
                      },
                      shape: {
                        type: 'STRING',
                        description: 'Optional shape to drop (star, heart, circle, diamond, portal, lightning, triangle, crown).',
                      },
                      count: {
                        type: 'NUMBER',
                        description: 'Optional number of shapes to drop (1 to 8). Default 4.',
                      },
                      color: {
                        type: 'STRING',
                        description: 'Optional color: cyan, blue, violet, magenta, red, orange, gold, lime, emerald, teal, white, prism, or hex.',
                      },
                    },
                    required: ['action'],
                  },
                },
                {
                  name: 'set_face_filter',
                  description:
                    'Applies or removes a live face-landmark-locked AR filter/accessory (crown, neon shades, laser eyes, angel halo, devil horns, cat ears & whiskers, or cyber HUD mask) that moves and tilts with the user head.',
                  parameters: {
                    type: 'OBJECT',
                    properties: {
                      filter: {
                        type: 'STRING',
                        description:
                          'One of: crown, shades, lasers, halo, horns, cat, ironman, or all_off.',
                      },
                      enabled: {
                        type: 'BOOLEAN',
                        description: 'true to put the filter on, false to remove it. Default true.',
                      },
                      color: {
                        type: 'STRING',
                        description: 'Optional color: cyan, blue, violet, magenta, red, orange, gold, lime, emerald, teal, white, prism, or hex.',
                      },
                    },
                    required: ['filter'],
                  },
                },
                {
                  name: 'clear_canvas',
                  description: 'Clears all drawings on the live air-canvas with a shockwave burst.',
                  parameters: {
                    type: 'OBJECT',
                    properties: {},
                  },
                },
              ],
            },
          ],
          inputAudioTranscription: {},
          outputAudioTranscription: {},
        },
      };
      upstreamWs.send(JSON.stringify(setupPayload));
      safeSendClient({ type: 'relay_status', status: 'connecting', model: modelName });
    });

    upstreamWs.on('message', (data) => {
      if (closed) return;
      const text = typeof data === 'string' ? data : data.toString('utf8');
      try {
        const msg = JSON.parse(text);
        if (msg.setupComplete && !setupDone) {
          setupDone = true;
          console.log(`[gemini-live] setupComplete! ready (${modelName})`);
          safeSendClient({ type: 'relay_status', status: 'live', model: modelName });
        }
        if (msg.toolCall?.functionCalls?.length) {
          console.log(
            '[gemini-live] -> TOOL_CALL:',
            JSON.stringify(msg.toolCall.functionCalls.map((f) => ({ name: f.name, args: f.args }))),
          );
        }
        if (msg.serverContent?.inputTranscription?.text) {
          inTxPreview += msg.serverContent.inputTranscription.text;
        }
        if (msg.serverContent?.outputTranscription?.text) {
          outTxPreview += msg.serverContent.outputTranscription.text;
        }
        if (msg.serverContent?.turnComplete) {
          if (inTxPreview.trim()) console.log('[gemini-live] -> HEARD USER:', inTxPreview.trim());
          if (outTxPreview.trim()) console.log('[gemini-live] -> AI SPOKE:', outTxPreview.trim());
          inTxPreview = '';
          outTxPreview = '';
        }
      } catch {
        // forward raw text
      }
      if (clientWs.readyState === WebSocket.OPEN) {
        clientWs.send(text);
      }
    });

    upstreamWs.on('error', (err) => {
      console.error('[gemini-live] upstream error:', err.message);
      safeSendClient({
        type: 'relay_error',
        message: `Gemini Live connection error: ${err.message}`,
      });
      closeBoth();
    });

    upstreamWs.on('close', (code, reason) => {
      const reasonStr = reason?.toString('utf8') || '';
      console.log(`[gemini-live] upstream closed code=${code} reason=${reasonStr}`);
      safeSendClient({
        type: 'relay_status',
        status: 'closed',
        code,
        reason: reasonStr,
      });
      closeBoth();
    });

    clientWs.on('message', (data) => {
      if (closed || upstreamWs.readyState !== WebSocket.OPEN) return;
      const raw = typeof data === 'string' ? data : data.toString('utf8');
      try {
        const parsed = JSON.parse(raw);
        if (parsed.realtimeInput?.audio || parsed.realtimeInput?.mediaChunks?.some((m) => m.mimeType?.startsWith('audio/'))) {
          clientAudioCount++;
        }
        if (parsed.realtimeInput?.video || parsed.realtimeInput?.mediaChunks?.some((m) => m.mimeType?.startsWith('image/'))) {
          clientVideoCount++;
        }
        if (parsed.toolResponse) {
          console.log('[gemini-live] <- TOOL_RESPONSE:', JSON.stringify(parsed.toolResponse));
        }
        const now = Date.now();
        if (now - lastClientLogAt >= 4000 && (clientAudioCount > 0 || clientVideoCount > 0)) {
          console.log(
            `[gemini-live] <- client stream (4s): audioChunks=${clientAudioCount}, videoFrames=${clientVideoCount}`,
          );
          clientAudioCount = 0;
          clientVideoCount = 0;
          lastClientLogAt = now;
        }
      } catch {
        // ignore parse errors for logging
      }
      upstreamWs.send(raw);
    });

    clientWs.on('close', closeBoth);
    clientWs.on('error', closeBoth);
  });
}
