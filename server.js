require('dotenv').config();
const express = require('express');
const { createServer } = require('http');
const { WebSocketServer } = require('ws');
const path = require('path');

const state = require('./src/state');
const music = require('./src/music');
const router = require('./src/router');
const context = require('./src/context');
const brain = require('./src/claude');
const scheduler = require('./src/scheduler');

const app = express();
const server = createServer(app);
const wss = new WebSocketServer({ server, path: '/stream' });

app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

// --- WebSocket ---
const clients = new Set();
wss.on('connection', (ws) => {
  clients.add(ws);
  ws.send(JSON.stringify({ type: 'now', data: state.getNowPlaying() }));
  ws.on('close', () => clients.delete(ws));
});

function broadcast(type, data) {
  const msg = JSON.stringify({ type, data });
  for (const ws of clients) {
    if (ws.readyState === 1) ws.send(msg);
  }
}

// --- API Routes ---
app.post('/api/chat', async (req, res) => {
  try {
    const { message } = req.body;
    const result = await router.handle(message, { state, music, brain, context, broadcast });
    res.json(result);
  } catch (err) {
    console.error('[chat]', err);
    res.status(500).json({ error: err.message });
  }
});

app.get('/api/next', async (req, res) => {
  try {
    const result = await router.next({ state, music, brain, context, broadcast });
    res.json(result);
  } catch (err) {
    console.error('[next]', err);
    res.status(500).json({ error: err.message });
  }
});

app.get('/api/now', (req, res) => {
  res.json(state.getNowPlaying());
});

app.get('/api/taste', (req, res) => {
  const taste = context.getUserTaste();
  res.json(taste);
});

app.get('/api/plan/today', async (req, res) => {
  try {
    const plan = await scheduler.getTodayPlan({ state, brain, context });
    res.json(plan);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// --- Start ---
const PORT = process.env.PORT || 8080;

(async () => {
  await state.init();
  server.listen(PORT, () => {
    console.log(`Claudio is live at http://localhost:${PORT}`);
    scheduler.start({ state, music, brain, context, broadcast });
  });
})();
