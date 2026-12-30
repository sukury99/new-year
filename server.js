const fs = require('fs');
const http = require('http');
const os = require('os');
const path = require('path');
const { URL } = require('url');
const { WebSocketServer } = require('./lib/miniws');

// Load .env if present (zero extra dependencies)
const envPath = path.join(__dirname, '.env');
if (fs.existsSync(envPath)) {
  const lines = fs.readFileSync(envPath, 'utf8').split(/\r?\n/);
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const eq = trimmed.indexOf('=');
    if (eq > 0) {
      const k = trimmed.slice(0, eq).trim();
      const v = trimmed.slice(eq + 1).trim().replace(/^["']|["']$/g, '');
      if (k && !process.env[k]) process.env[k] = v;
    }
  }
}

const { ROUNDS, FINAL_QUESTION } = require('./data/questions');
const { generateHostLine, generateGeminiHostLine, GEMINI_EVENTS } = require('./data/hostEngine');
const { createBunkerController } = require('./lib/bunkerGame');

const bunker = createBunkerController();

const PORT = process.env.PORT || 3000;
const PUBLIC_DIR = path.join(__dirname, 'public');

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon'
};

function getLocalIPs() {
  const interfaces = os.networkInterfaces();
  const candidates = [];

  for (const [name, ifaceList] of Object.entries(interfaces)) {
    if (!ifaceList) continue;
    const lowerName = name.toLowerCase();
    const isVirtual =
      lowerName.includes('virtual') ||
      lowerName.includes('vethernet') ||
      lowerName.includes('vmware') ||
      lowerName.includes('vbox') ||
      lowerName.includes('wsl') ||
      lowerName.includes('docker') ||
      lowerName.includes('tailscale') ||
      lowerName.includes('zerotier') ||
      lowerName.includes('radmin');

    for (const iface of ifaceList) {
      if (iface.family === 'IPv4' && !iface.internal) {
        let priority = 10;
        if (lowerName.includes('wi-fi') || lowerName.includes('wifi') || lowerName.includes('wlan') || lowerName.includes('беспровод')) {
          priority = 1;
        } else if (lowerName.includes('ethernet') || lowerName.includes('eth')) {
          priority = 2;
        } else if (isVirtual) {
          priority = 50;
        }
        if (iface.address.startsWith('192.168.')) priority -= 0.5;
        candidates.push({ name, address: iface.address, priority });
      }
    }
  }

  candidates.sort((a, b) => a.priority - b.priority);
  return candidates;
}

const localIPs = getLocalIPs();
const primaryIP = localIPs.length > 0 ? localIPs[0].address : 'localhost';
const joinUrl = `http://${primaryIP}:${PORT}/play`;

const server = http.createServer((req, res) => {
  const parsed = new URL(req.url, `http://localhost:${PORT}`);
  const pathname = parsed.pathname;

  if (pathname === '/api/info') {
    const customIp = parsed.searchParams.get('ip');
    const game = parsed.searchParams.get('game') || 'bunker';
    const activeIp = customIp || primaryIP;
    const playRoute = game === 'svoya' ? '/play-svoya' : '/play';
    const url = `http://${activeIp}:${PORT}${playRoute}`;
    res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
    res.end(
      JSON.stringify({
        port: PORT,
        primaryIP: activeIp,
        joinUrl: url,
        allIPs: localIPs.map(i => ({ name: i.name, address: i.address })),
        geminiEnabled: Boolean(process.env.GEMINI_API_KEY)
      })
    );
    return;
  }

  let relPath = pathname;
  if (pathname === '/') relPath = '/bunker-tv.html';
  else if (pathname === '/play') relPath = '/bunker-phone.html';
  else if (pathname === '/svoya') relPath = '/tv.html';
  else if (pathname === '/play-svoya') relPath = '/phone.html';
  const safePath = path.normalize(relPath).replace(/^(\.\.[/\\])+/, '');
  const filePath = path.join(PUBLIC_DIR, safePath);

  if (!filePath.startsWith(PUBLIC_DIR)) {
    res.writeHead(403);
    res.end('Forbidden');
    return;
  }

  fs.readFile(filePath, (err, content) => {
    if (err) {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Not found');
      return;
    }
    const ext = path.extname(filePath).toLowerCase();
    res.writeHead(200, { 'Content-Type': MIME_TYPES[ext] || 'application/octet-stream' });
    res.end(content);
  });
});

const wss = new WebSocketServer({ server });

// --- Game State ---
const DEFAULT_AVATARS = ['🎅', '🦌', '⛄', '🎄', '🦊', '🐧', '🐻‍❄️', '🎁'];

let hostMsgCounter = 1;
let gameState = createInitialState();

function createInitialState() {
  return {
    phase: 'lobby', // lobby | board | cat_transfer | question | final_wager | final_question | final_reveal | gameover
    roundIndex: 0,
    teams: [],
    answeredIds: [],
    activeTeamId: null,
    currentQuestion: null,
    buzz: {
      open: false,
      buzzedTeamId: null,
      lockedOutTeamIds: [],
      answerRevealed: false,
      isSteal: false
    },
    timer: null, // { endTime, duration, label }
    finalState: {
      wagersSubmitted: [],
      answersSubmitted: [],
      revealIndex: -1
    },
    hostMessage: {
      id: hostMsgCounter++,
      mood: 'happy',
      text: 'С наступающим Новым годом! Сканируйте QR-код с телефонов, собирайте команды и погнали выяснять, кто тут главный гений за столом!'
    },
    lastEvent: null // { type, teamId, delta, id } for TV animations & SFX
  };
}

let eventCounter = 1;
function setEvent(type, extra = {}) {
  gameState.lastEvent = { id: eventCounter++, type, ...extra };
}

let activeHostRequestId = 0;

function setHostLine(eventType, ctx = {}) {
  const reqId = ++activeHostRequestId;
  const fullCtx = {
    ...ctx,
    teams: gameState.teams.map(t => ({ name: t.name, score: t.score }))
  };

  if (process.env.GEMINI_API_KEY && GEMINI_EVENTS.has(eventType)) {
    const fallback = generateHostLine(eventType, fullCtx);
    gameState.hostMessage = {
      id: hostMsgCounter++,
      mood: fallback.mood,
      text: '🎅 Дед Мороз 2.0 придумывает подколку…'
    };
    generateGeminiHostLine(eventType, fullCtx).then(aiLine => {
      if (reqId !== activeHostRequestId) return; // newer event already happened
      const chosen = aiLine || fallback;
      gameState.hostMessage = {
        id: hostMsgCounter++,
        mood: chosen.mood,
        text: chosen.text
      };
      broadcast();
    });
    return;
  }

  const line = generateHostLine(eventType, fullCtx);
  gameState.hostMessage = {
    id: hostMsgCounter++,
    mood: line.mood,
    text: line.text
  };
}

function getLeaderId() {
  if (!gameState.teams.length) return null;
  const sorted = [...gameState.teams].sort((a, b) => b.score - a.score);
  if (sorted.length > 1 && sorted[0].score === sorted[1].score) return null;
  return sorted[0].id;
}

function sanitizeStateForPhone(teamId) {
  const round = ROUNDS[gameState.roundIndex];
  const myTeam = gameState.teams.find(t => t.id === teamId) || null;
  return {
    phase: gameState.phase,
    roundIndex: gameState.roundIndex,
    roundTitle: round ? round.title : '',
    teams: gameState.teams.map(t => ({
      id: t.id,
      name: t.name,
      avatar: t.avatar,
      score: t.score,
      connected: t.connected,
      finalWagerDone: t.finalWager !== null && t.finalWager !== undefined,
      finalAnswerDone: t.finalAnswer !== null && t.finalAnswer !== undefined
    })),
    myTeam,
    activeTeamId: gameState.activeTeamId,
    currentQuestion: gameState.currentQuestion
      ? {
          category: gameState.currentQuestion.category,
          points: gameState.currentQuestion.points,
          text: gameState.currentQuestion.text,
          type: gameState.currentQuestion.type
        }
      : null,
    buzz: gameState.buzz,
    timer: gameState.timer,
    finalQuestion:
      gameState.phase === 'final_question' || gameState.phase === 'final_reveal'
        ? { category: FINAL_QUESTION.category, text: FINAL_QUESTION.text }
        : { category: FINAL_QUESTION.category },
    hostMessage: gameState.hostMessage
  };
}

function sanitizeStateForTV() {
  const round = ROUNDS[gameState.roundIndex];
  return {
    phase: gameState.phase,
    roundIndex: gameState.roundIndex,
    totalRounds: ROUNDS.length,
    round: round
      ? {
          title: round.title,
          subtitle: round.subtitle,
          categories: round.categories.map((c, ci) => ({
            title: c.title,
            icon: c.icon,
            questions: c.questions.map((q, qi) => ({
              id: `r${gameState.roundIndex}-c${ci}-q${qi}`,
              points: q.points,
              answered: gameState.answeredIds.includes(`r${gameState.roundIndex}-c${ci}-q${qi}`)
            }))
          }))
        }
      : null,
    teams: gameState.teams,
    answeredCount: gameState.answeredIds.length,
    activeTeamId: gameState.activeTeamId,
    currentQuestion: gameState.currentQuestion
      ? {
          ...gameState.currentQuestion,
          answer: gameState.buzz.answerRevealed ? gameState.currentQuestion.answer : null,
          note: gameState.buzz.answerRevealed ? gameState.currentQuestion.note : null
        }
      : null,
    buzz: gameState.buzz,
    timer: gameState.timer,
    finalQuestion: {
      category: FINAL_QUESTION.category,
      text: gameState.phase === 'final_question' || gameState.phase === 'final_reveal' ? FINAL_QUESTION.text : null,
      answer: gameState.phase === 'final_reveal' ? FINAL_QUESTION.answer : null,
      note: gameState.phase === 'final_reveal' ? FINAL_QUESTION.note : null
    },
    finalState: gameState.finalState,
    hostMessage: gameState.hostMessage,
    lastEvent: gameState.lastEvent
  };
}

// Track sockets
const tvSockets = new Set();
const phoneSockets = new Map(); // ws -> { teamId }

function broadcast() {
  const tvPayload = JSON.stringify({ type: 'state', state: sanitizeStateForTV() });
  for (const ws of tvSockets) {
    if (ws.readyState === 1) ws.send(tvPayload);
  }
  for (const [ws, meta] of phoneSockets.entries()) {
    if (ws.readyState === 1) {
      ws.send(JSON.stringify({ type: 'state', state: sanitizeStateForPhone(meta.teamId) }));
    }
  }
}

function updateTeamConnectionFlags() {
  const connectedTeamIds = new Set();
  for (const meta of phoneSockets.values()) {
    if (meta.teamId) connectedTeamIds.add(meta.teamId);
  }
  for (const team of gameState.teams) {
    team.connected = connectedTeamIds.has(team.id);
  }
}

function isRoundComplete() {
  const round = ROUNDS[gameState.roundIndex];
  if (!round) return true;
  let total = 0;
  let done = 0;
  round.categories.forEach((c, ci) => {
    c.questions.forEach((q, qi) => {
      total++;
      if (gameState.answeredIds.includes(`r${gameState.roundIndex}-c${ci}-q${qi}`)) done++;
    });
  });
  return done >= total;
}

function finishCurrentQuestion(markAnswered = true) {
  if (markAnswered && gameState.currentQuestion) {
    if (!gameState.answeredIds.includes(gameState.currentQuestion.id)) {
      gameState.answeredIds.push(gameState.currentQuestion.id);
    }
  }
  gameState.currentQuestion = null;
  gameState.buzz = {
    open: false,
    buzzedTeamId: null,
    lockedOutTeamIds: [],
    answerRevealed: false,
    isSteal: false
  };
  gameState.timer = null;

  if (isRoundComplete()) {
    if (gameState.roundIndex < ROUNDS.length - 1) {
      gameState.roundIndex++;
      gameState.phase = 'board';
      setEvent('round_change', { roundIndex: gameState.roundIndex });
      setHostLine('round_change', { roundTitle: ROUNDS[gameState.roundIndex].title });
    } else {
      startFinalWager();
    }
  } else {
    gameState.phase = 'board';
  }
}

function startFinalWager() {
  gameState.phase = 'final_wager';
  gameState.currentQuestion = null;
  gameState.timer = null;
  gameState.teams.forEach(t => {
    t.finalWager = null;
    t.finalAnswer = null;
    t.finalJudged = false;
    t.finalCorrect = null;
  });
  gameState.finalState = { revealIndex: -1 };
  setEvent('final_start');
  setHostLine('final_start', { category: FINAL_QUESTION.category });
}

wss.on('connection', ws => {
  ws.on('message', raw => {
    let msg;
    try {
      msg = JSON.parse(raw.toString());
    } catch {
      return;
    }

    // Route Bunker messages to Bunker controller
    if (bunker.handleMessage(ws, msg)) {
      return;
    }

    // --- Client Registration ---
    if (msg.type === 'register_tv') {
      tvSockets.add(ws);
      ws.send(JSON.stringify({ type: 'state', state: sanitizeStateForTV() }));
      return;
    }

    if (msg.type === 'register_phone') {
      const existing = msg.teamId ? gameState.teams.find(t => t.id === msg.teamId) : null;
      phoneSockets.set(ws, { teamId: existing ? existing.id : null });
      updateTeamConnectionFlags();
      broadcast();
      return;
    }

    // --- Phone Actions ---
    if (msg.type === 'join_team') {
      const name = String(msg.name || '').trim().slice(0, 28);
      if (!name) return;
      const avatar = msg.avatar || DEFAULT_AVATARS[gameState.teams.length % DEFAULT_AVATARS.length];
      let team;

      if (msg.existingTeamId) {
        team = gameState.teams.find(t => t.id === msg.existingTeamId);
      }

      if (!team) {
        const id = 'team_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 6);
        team = {
          id,
          name,
          avatar,
          score: 0,
          connected: true,
          streak: 0,
          wrongStreak: 0,
          finalWager: null,
          finalAnswer: null,
          finalJudged: false,
          finalCorrect: null
        };
        gameState.teams.push(team);
        if (!gameState.activeTeamId) gameState.activeTeamId = team.id;
        setEvent('team_join', { teamId: team.id });
        setHostLine('team_join', { teamName: team.name });
      } else {
        team.name = name;
        if (msg.avatar) team.avatar = msg.avatar;
      }

      phoneSockets.set(ws, { teamId: team.id });
      updateTeamConnectionFlags();
      ws.send(JSON.stringify({ type: 'joined', teamId: team.id }));
      broadcast();
      return;
    }

    if (msg.type === 'attach_team') {
      const team = gameState.teams.find(t => t.id === msg.teamId);
      if (!team) return;
      phoneSockets.set(ws, { teamId: team.id });
      updateTeamConnectionFlags();
      ws.send(JSON.stringify({ type: 'joined', teamId: team.id }));
      broadcast();
      return;
    }

    if (msg.type === 'buzz') {
      const meta = phoneSockets.get(ws);
      const teamId = msg.teamId || (meta && meta.teamId);
      handleBuzz(teamId);
      return;
    }

    if (msg.type === 'submit_final_wager') {
      const meta = phoneSockets.get(ws);
      const teamId = msg.teamId || (meta && meta.teamId);
      const team = gameState.teams.find(t => t.id === teamId);
      if (!team || gameState.phase !== 'final_wager') return;
      const maxWager = Math.max(team.score, 500);
      const wager = Math.max(0, Math.min(maxWager, Math.round(Number(msg.wager) || 0)));
      team.finalWager = wager;
      setEvent('wager_placed', { teamId: team.id });
      broadcast();
      return;
    }

    if (msg.type === 'submit_final_answer') {
      const meta = phoneSockets.get(ws);
      const teamId = msg.teamId || (meta && meta.teamId);
      const team = gameState.teams.find(t => t.id === teamId);
      if (!team || gameState.phase !== 'final_question') return;
      team.finalAnswer = String(msg.answer || '').trim().slice(0, 120) || '(нет ответа)';
      setEvent('final_answer_placed', { teamId: team.id });
      broadcast();
      return;
    }

    // --- TV / Host Actions ---
    if (msg.type === 'add_team_manual') {
      const name = String(msg.name || '').trim().slice(0, 28) || `Команда ${gameState.teams.length + 1}`;
      const avatar = msg.avatar || DEFAULT_AVATARS[gameState.teams.length % DEFAULT_AVATARS.length];
      const id = 'team_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 6);
      const team = {
        id,
        name,
        avatar,
        score: 0,
        connected: false,
        streak: 0,
        wrongStreak: 0,
        finalWager: null,
        finalAnswer: null,
        finalJudged: false,
        finalCorrect: null
      };
      gameState.teams.push(team);
      if (!gameState.activeTeamId) gameState.activeTeamId = team.id;
      setEvent('team_join', { teamId: team.id });
      setHostLine('team_join', { teamName: team.name });
      broadcast();
      return;
    }

    if (msg.type === 'remove_team') {
      gameState.teams = gameState.teams.filter(t => t.id !== msg.teamId);
      for (const [sock, meta] of phoneSockets.entries()) {
        if (meta.teamId === msg.teamId) {
          meta.teamId = null;
          sock.send(JSON.stringify({ type: 'kicked' }));
        }
      }
      if (gameState.activeTeamId === msg.teamId) {
        gameState.activeTeamId = gameState.teams[0] ? gameState.teams[0].id : null;
      }
      broadcast();
      return;
    }

    if (msg.type === 'start_game') {
      if (gameState.teams.length === 0) {
        // Create 3 default family teams if none joined yet
        const presets = [
          { name: 'Команда 1', avatar: '🎅' },
          { name: 'Команда 2', avatar: '🦌' },
          { name: 'Команда 3', avatar: '⛄' }
        ];
        presets.forEach((p, idx) => {
          gameState.teams.push({
            id: `team_default_${idx + 1}`,
            name: p.name,
            avatar: p.avatar,
            score: 0,
            connected: false,
            streak: 0,
            wrongStreak: 0,
            finalWager: null,
            finalAnswer: null,
            finalJudged: false,
            finalCorrect: null
          });
        });
      }
      gameState.phase = 'board';
      gameState.roundIndex = 0;
      gameState.activeTeamId = gameState.teams[0].id;
      setEvent('game_start');
      setHostLine('game_start', { teamName: gameState.teams[0].name });
      broadcast();
      return;
    }

    if (msg.type === 'select_question') {
      if (gameState.phase !== 'board') return;
      const { catIndex, qIndex } = msg;
      const round = ROUNDS[gameState.roundIndex];
      if (!round || !round.categories[catIndex] || !round.categories[catIndex].questions[qIndex]) return;
      const qId = `r${gameState.roundIndex}-c${catIndex}-q${qIndex}`;
      if (gameState.answeredIds.includes(qId)) return;

      const cat = round.categories[catIndex];
      const q = cat.questions[qIndex];

      gameState.currentQuestion = {
        id: qId,
        roundIndex: gameState.roundIndex,
        catIndex,
        qIndex,
        category: cat.title,
        categoryIcon: cat.icon,
        points: q.points,
        text: q.text,
        answer: q.answer,
        note: q.note || '',
        type: q.type || 'normal'
      };

      if (q.type === 'cat' && gameState.teams.length > 1) {
        gameState.phase = 'cat_transfer';
        gameState.buzz = { open: false, buzzedTeamId: null, lockedOutTeamIds: [], answerRevealed: false, isSteal: false };
        gameState.timer = null;
        const picker = gameState.teams.find(t => t.id === gameState.activeTeamId);
        setEvent('cat_in_bag');
        setHostLine('cat_in_bag', { teamName: picker ? picker.name : 'Команда', points: q.points });
      } else {
        openNormalQuestion();
      }
      broadcast();
      return;
    }

    if (msg.type === 'assign_cat_team') {
      if (gameState.phase !== 'cat_transfer' || !gameState.currentQuestion) return;
      const target = gameState.teams.find(t => t.id === msg.teamId);
      if (!target) return;
      gameState.phase = 'question';
      gameState.buzz = {
        open: false,
        buzzedTeamId: target.id,
        lockedOutTeamIds: gameState.teams.filter(t => t.id !== target.id).map(t => t.id),
        answerRevealed: false,
        isSteal: false
      };
      gameState.timer = { endTime: Date.now() + 25000, duration: 25, label: 'Время на ответ' };
      setEvent('cat_assigned', { teamId: target.id });
      setHostLine('cat_assigned', { teamName: target.name, points: gameState.currentQuestion.points });
      broadcast();
      return;
    }

    if (msg.type === 'manual_buzz') {
      handleBuzz(msg.teamId);
      return;
    }

    if (msg.type === 'reveal_answer') {
      if (gameState.phase !== 'question' || !gameState.currentQuestion) return;
      gameState.buzz.answerRevealed = true;
      gameState.buzz.open = false;
      gameState.timer = null;
      setEvent('reveal');
      broadcast();
      return;
    }

    if (msg.type === 'judge_answer') {
      if (gameState.phase !== 'question' || !gameState.currentQuestion) return;
      const teamId = gameState.buzz.buzzedTeamId;
      const team = gameState.teams.find(t => t.id === teamId);
      if (!team) return;

      const prevLeader = getLeaderId();
      const points = gameState.currentQuestion.points;
      const wasSteal = gameState.buzz.isSteal;

      if (msg.correct) {
        team.score += points;
        team.streak = (team.streak || 0) + 1;
        team.wrongStreak = 0;
        gameState.activeTeamId = team.id;

        const newLeader = getLeaderId();
        setEvent('correct', { teamId: team.id, delta: points });

        if (newLeader === team.id && prevLeader && prevLeader !== team.id) {
          setHostLine('new_leader', { teamName: team.name, points, score: team.score });
        } else if (wasSteal) {
          setHostLine('steal_correct', { teamName: team.name, points, score: team.score });
        } else if (team.streak >= 3) {
          setHostLine('streak', { teamName: team.name, points, streak: team.streak });
        } else {
          setHostLine('correct', { teamName: team.name, points, score: team.score });
        }

        gameState.buzz.answerRevealed = true;
        gameState.buzz.open = false;
        gameState.timer = null;
        broadcast();
      } else {
        team.score -= points;
        team.streak = 0;
        team.wrongStreak = (team.wrongStreak || 0) + 1;
        if (!gameState.buzz.lockedOutTeamIds.includes(team.id)) {
          gameState.buzz.lockedOutTeamIds.push(team.id);
        }

        setEvent('wrong', { teamId: team.id, delta: -points });

        const remainingTeams = gameState.teams.filter(
          t => !gameState.buzz.lockedOutTeamIds.includes(t.id)
        );

        if (team.wrongStreak >= 2) {
          setHostLine('wrong_streak', { teamName: team.name, points, score: team.score });
        } else {
          setHostLine('wrong', { teamName: team.name, points, score: team.score });
        }

        if (remainingTeams.length > 0 && !gameState.buzz.answerRevealed) {
          // Re-open buzzers for steal!
          gameState.buzz.buzzedTeamId = null;
          gameState.buzz.open = true;
          gameState.buzz.isSteal = true;
          gameState.timer = { endTime: Date.now() + 15000, duration: 15, label: 'Перехват!' };
        } else {
          gameState.buzz.buzzedTeamId = null;
          gameState.buzz.open = false;
          gameState.buzz.answerRevealed = true;
          gameState.timer = null;
        }
        broadcast();
      }
      return;
    }

    if (msg.type === 'next_from_question') {
      if (gameState.phase !== 'question') return;
      if (!gameState.buzz.answerRevealed) {
        setHostLine('nobody_answered', { answer: gameState.currentQuestion ? gameState.currentQuestion.answer : '' });
      }
      finishCurrentQuestion(true);
      broadcast();
      return;
    }

    if (msg.type === 'switch_round') {
      const targetRound = Number(msg.roundIndex);
      if (targetRound >= 0 && targetRound < ROUNDS.length) {
        gameState.roundIndex = targetRound;
        gameState.phase = 'board';
        gameState.currentQuestion = null;
        setEvent('round_change', { roundIndex: targetRound });
        setHostLine('round_change', { roundTitle: ROUNDS[targetRound].title });
        broadcast();
      }
      return;
    }

    if (msg.type === 'go_to_final') {
      startFinalWager();
      broadcast();
      return;
    }

    if (msg.type === 'start_final_question') {
      if (gameState.phase !== 'final_wager') return;
      // Default wager to 0 if any team didn't submit
      gameState.teams.forEach(t => {
        if (t.finalWager === null || t.finalWager === undefined) t.finalWager = 0;
      });
      gameState.phase = 'final_question';
      gameState.timer = { endTime: Date.now() + 60000, duration: 60, label: 'Финальный вопрос' };
      setEvent('final_question_open');
      setHostLine('final_question_open');
      broadcast();
      return;
    }

    if (msg.type === 'start_final_reveal') {
      if (gameState.phase !== 'final_question') return;
      gameState.teams.forEach(t => {
        if (!t.finalAnswer) t.finalAnswer = '(ответ не отправлен)';
      });
      gameState.phase = 'final_reveal';
      gameState.timer = null;
      setEvent('reveal');
      setHostLine('final_reveal');
      broadcast();
      return;
    }

    if (msg.type === 'judge_final_team') {
      if (gameState.phase !== 'final_reveal') return;
      const team = gameState.teams.find(t => t.id === msg.teamId);
      if (!team || team.finalJudged) return;
      team.finalJudged = true;
      team.finalCorrect = !!msg.correct;
      const wager = team.finalWager || 0;
      if (msg.correct) {
        team.score += wager;
        setEvent('correct', { teamId: team.id, delta: wager });
        setHostLine('final_team_correct', { teamName: team.name, points: wager, score: team.score });
      } else {
        team.score -= wager;
        setEvent('wrong', { teamId: team.id, delta: -wager });
        setHostLine('final_team_wrong', { teamName: team.name, points: wager, score: team.score });
      }
      broadcast();
      return;
    }

    if (msg.type === 'finish_game') {
      gameState.phase = 'gameover';
      const sorted = [...gameState.teams].sort((a, b) => b.score - a.score);
      const winner = sorted[0];
      setEvent('gameover', { winnerId: winner ? winner.id : null });
      setHostLine('gameover', {
        teamName: winner ? winner.name : 'Все',
        score: winner ? winner.score : 0
      });
      broadcast();
      return;
    }

    if (msg.type === 'adjust_score') {
      const team = gameState.teams.find(t => t.id === msg.teamId);
      if (!team) return;
      const delta = Number(msg.delta) || 0;
      team.score += delta;
      broadcast();
      return;
    }

    if (msg.type === 'set_active_team') {
      if (gameState.teams.some(t => t.id === msg.teamId)) {
        gameState.activeTeamId = msg.teamId;
        broadcast();
      }
      return;
    }

    if (msg.type === 'host_joke') {
      setHostLine('random_banter');
      broadcast();
      return;
    }

    if (msg.type === 'reset_game') {
      const preservedTeams = gameState.teams.map(t => ({
        ...t,
        score: 0,
        streak: 0,
        wrongStreak: 0,
        finalWager: null,
        finalAnswer: null,
        finalJudged: false,
        finalCorrect: null
      }));
      gameState = createInitialState();
      gameState.teams = preservedTeams;
      gameState.activeTeamId = preservedTeams[0] ? preservedTeams[0].id : null;
      broadcast();
      return;
    }
  });

  ws.on('close', () => {
    bunker.handleClose(ws);
    tvSockets.delete(ws);
    if (phoneSockets.has(ws)) {
      phoneSockets.delete(ws);
      updateTeamConnectionFlags();
      broadcast();
    }
  });
});

function openNormalQuestion() {
  gameState.phase = 'question';
  gameState.buzz = {
    open: true,
    buzzedTeamId: null,
    lockedOutTeamIds: [],
    answerRevealed: false,
    isSteal: false
  };
  gameState.timer = { endTime: Date.now() + 30000, duration: 30, label: 'Жмите кнопку!' };
  setEvent('question_open', { points: gameState.currentQuestion.points });
  setHostLine('question_open', {
    category: gameState.currentQuestion.category,
    points: gameState.currentQuestion.points
  });
}

function handleBuzz(teamId) {
  if (gameState.phase !== 'question' || !gameState.buzz.open) return;
  if (!teamId) return;
  if (gameState.buzz.lockedOutTeamIds.includes(teamId)) return;
  const team = gameState.teams.find(t => t.id === teamId);
  if (!team) return;

  gameState.buzz.open = false;
  gameState.buzz.buzzedTeamId = team.id;
  gameState.timer = { endTime: Date.now() + 15000, duration: 15, label: `Отвечает: ${team.name}` };
  setEvent('buzz', { teamId: team.id });
  setHostLine('buzz', { teamName: team.name, points: gameState.currentQuestion.points });
  broadcast();
}

server.listen(PORT, '0.0.0.0', () => {
  console.log('');
  console.log('======================================================');
  console.log('  ☢️ НОВОГОДНИЙ БУНКЕР + 🎄 СВОЯ ИГРА ЗАПУЩЕНЫ!       ');
  console.log('======================================================');
  console.log(`  ☢️ Бункер (ТВ на ноутбуке):         http://localhost:${PORT}`);
  console.log(`  📱 Бункер (телефоны по Wi-Fi):      ${joinUrl}`);
  console.log(`  🎄 Своя Игра (ТВ):                  http://localhost:${PORT}/svoya`);
  console.log(`  🎅 ИИ-ведущий:                      ${process.env.GEMINI_API_KEY ? 'Gemini API + встроенный фолбэк' : 'Встроенный (офлайн)'}`);
  if (localIPs.length > 1) {
    console.log('  🌐 Все найденные IP ноутбука:');
    localIPs.forEach(i => console.log(`     - ${i.name}: http://${i.address}:${PORT}/play`));
  }
  console.log('======================================================');
  console.log('');
});
