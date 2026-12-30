const {
  CATASTROPHES,
  BUNKERS,
  PROFESSIONS,
  BIOLOGIES,
  HEALTHS,
  HOBBIES,
  BAGGAGES,
  FACTS,
  SPECIAL_CARDS,
  shuffle
} = require('../data/bunkerCards');

const {
  generateBunkerHostFallback,
  generateBunkerGeminiLine,
  GEMINI_BUNKER_EVENTS
} = require('../data/bunkerHost');

const TRAIT_META = [
  { key: 'profession', label: 'Профессия', icon: '👤' },
  { key: 'biology', label: 'Биология', icon: '🧬' },
  { key: 'health', label: 'Здоровье', icon: '❤️' },
  { key: 'hobby', label: 'Хобби', icon: '🎨' },
  { key: 'baggage', label: 'Багаж', icon: '🎒' },
  { key: 'fact', label: 'Факт', icon: '⭐' }
];

const AVATARS = ['🧑‍🚀', '🦊', '🐧', '🎅', '🧝', '🐻‍❄️', '🦉', '🦌'];

function createBunkerController() {
  const tvSockets = new Set();
  const phoneSockets = new Map(); // ws -> { playerId }

  let msgCounter = 1;
  let eventCounter = 1;
  let activeHostReq = 0;

  let state = createInitialState();

  function createInitialState() {
    return {
      phase: 'lobby', // lobby | playing | voting | vote_result | gameover
      round: 1,
      catastrophe: null,
      bunker: null,
      bunkerSlots: 3,
      players: [],
      votes: {}, // voterId -> targetId
      tieCandidates: null, // array of playerIds if tie revote
      lastVoteSummary: null, // { counts, exiledId, tieIds }
      speechTimer: null, // { endTime, duration, speakerName }
      hostMessage: {
        id: msgCounter++,
        mood: 'happy',
        text: 'Добро пожаловать в «Новогодний Бункер 2027»! Сканируйте QR-код с телефонов — в бункере хватит мест только ПОЛОВИНЕ семьи!'
      },
      lastEvent: null
    };
  }

  function setEvent(type, extra = {}) {
    state.lastEvent = { id: eventCounter++, type, ...extra };
  }

  function setHostLine(eventType, ctx = {}) {
    const reqId = ++activeHostReq;
    const enriched = {
      ...ctx,
      catastrophe: state.catastrophe ? state.catastrophe.title : '',
      bunker: state.bunker ? state.bunker.title : '',
      slots: state.bunkerSlots,
      round: state.round
    };

    if (process.env.GEMINI_API_KEY && GEMINI_BUNKER_EVENTS.has(eventType)) {
      const fallback = generateBunkerHostFallback(eventType, enriched);
      state.hostMessage = {
        id: msgCounter++,
        mood: fallback.mood,
        text: '🎙️ Комендант Бункера оценивает ситуацию…'
      };
      generateBunkerGeminiLine(eventType, enriched).then(aiLine => {
        if (reqId !== activeHostReq) return;
        const chosen = aiLine || fallback;
        state.hostMessage = { id: msgCounter++, mood: chosen.mood, text: chosen.text };
        broadcast();
      });
      return;
    }

    const line = generateBunkerHostFallback(eventType, enriched);
    state.hostMessage = { id: msgCounter++, mood: line.mood, text: line.text };
  }

  function updateConnections() {
    const online = new Set();
    for (const meta of phoneSockets.values()) {
      if (meta.playerId) online.add(meta.playerId);
    }
    for (const p of state.players) {
      p.connected = online.has(p.id);
    }
  }

  function sanitizeForTV() {
    return {
      phase: state.phase,
      round: state.round,
      catastrophe: state.catastrophe,
      bunker: state.bunker,
      bunkerSlots: state.bunkerSlots,
      traitMeta: TRAIT_META,
      players: state.players.map(p => ({
        id: p.id,
        name: p.name,
        avatar: p.avatar,
        alive: p.alive,
        connected: p.connected,
        immune: p.immune,
        hasVoted: Boolean(state.votes[p.id]),
        specialUsed: p.specialUsed,
        specialTitle: p.specialUsed && p.special ? p.special.title : null,
        traits: Object.fromEntries(
          TRAIT_META.map(m => [
            m.key,
            {
              revealed: Boolean(p.revealed[m.key]),
              value: p.revealed[m.key] || state.phase === 'gameover' ? p.traits[m.key] : null
            }
          ])
        )
      })),
      tieCandidates: state.tieCandidates,
      lastVoteSummary: state.lastVoteSummary,
      speechTimer: state.speechTimer,
      hostMessage: state.hostMessage,
      lastEvent: state.lastEvent
    };
  }

  function sanitizeForPhone(playerId) {
    const me = state.players.find(p => p.id === playerId) || null;
    return {
      phase: state.phase,
      round: state.round,
      catastrophe: state.catastrophe,
      bunker: state.bunker,
      bunkerSlots: state.bunkerSlots,
      traitMeta: TRAIT_META,
      me: me
        ? {
            id: me.id,
            name: me.name,
            avatar: me.avatar,
            alive: me.alive,
            immune: me.immune,
            traits: me.traits,
            revealed: me.revealed,
            special: me.special,
            specialUsed: me.specialUsed,
            myVote: state.votes[me.id] || null
          }
        : null,
      players: state.players.map(p => ({
        id: p.id,
        name: p.name,
        avatar: p.avatar,
        alive: p.alive,
        immune: p.immune,
        connected: p.connected
      })),
      tieCandidates: state.tieCandidates,
      lastVoteSummary: state.lastVoteSummary,
      hostMessage: state.hostMessage
    };
  }

  function broadcast() {
    const tvPayload = JSON.stringify({ type: 'bunker_state', state: sanitizeForTV() });
    for (const ws of tvSockets) {
      if (ws.readyState === 1) ws.send(tvPayload);
    }
    for (const [ws, meta] of phoneSockets.entries()) {
      if (ws.readyState === 1) {
        ws.send(JSON.stringify({ type: 'bunker_state', state: sanitizeForPhone(meta.playerId) }));
      }
    }
  }

  function dealCards() {
    const profs = shuffle(PROFESSIONS);
    const bios = shuffle(BIOLOGIES);
    const healths = shuffle(HEALTHS);
    const hobbies = shuffle(HOBBIES);
    const bags = shuffle(BAGGAGES);
    const facts = shuffle(FACTS);
    const specials = shuffle(SPECIAL_CARDS);

    state.catastrophe = CATASTROPHES[Math.floor(Math.random() * CATASTROPHES.length)];
    state.bunker = BUNKERS[Math.floor(Math.random() * BUNKERS.length)];
    state.bunkerSlots = Math.max(1, Math.floor(state.players.length / 2));

    state.players.forEach((p, idx) => {
      p.alive = true;
      p.immune = false;
      p.specialUsed = false;
      p.revealed = {
        profession: false,
        biology: false,
        health: false,
        hobby: false,
        baggage: false,
        fact: false
      };
      p.traits = {
        profession: profs[idx % profs.length],
        biology: bios[idx % bios.length],
        health: healths[idx % healths.length],
        hobby: hobbies[idx % hobbies.length],
        baggage: bags[idx % bags.length],
        fact: facts[idx % facts.length]
      };
      p.special = specials[idx % specials.length];
    });
  }

  function resolveVoting() {
    const alivePlayers = state.players.filter(p => p.alive);
    const counts = {};
    alivePlayers.forEach(p => {
      counts[p.id] = 0;
    });

    for (const [voterId, targetId] of Object.entries(state.votes)) {
      const voter = state.players.find(p => p.id === voterId && p.alive);
      if (voter && counts[targetId] !== undefined) {
        counts[targetId]++;
      }
    }

    const candidates = state.tieCandidates
      ? alivePlayers.filter(p => state.tieCandidates.includes(p.id) && !p.immune)
      : alivePlayers.filter(p => !p.immune);

    let maxVotes = -1;
    let leaders = [];
    for (const c of candidates) {
      const v = counts[c.id] || 0;
      if (v > maxVotes) {
        maxVotes = v;
        leaders = [c.id];
      } else if (v === maxVotes) {
        leaders.push(c.id);
      }
    }

    if (maxVotes <= 0 || leaders.length > 1) {
      state.phase = 'vote_result';
      state.lastVoteSummary = { counts, exiledId: null, tieIds: leaders };
      setEvent('vote_tie');
      setHostLine('vote_tie');
      return;
    }

    const exiled = state.players.find(p => p.id === leaders[0]);
    if (exiled) {
      exiled.alive = false;
      // Reveal all traits of exiled player for fun!
      TRAIT_META.forEach(m => {
        exiled.revealed[m.key] = true;
      });
      const knownTraits = `${exiled.traits.profession}, ${exiled.traits.health}, ${exiled.traits.baggage}`;
      state.phase = 'vote_result';
      state.lastVoteSummary = { counts, exiledId: exiled.id, tieIds: [] };
      setEvent('player_exiled', { playerId: exiled.id });
      setHostLine('player_exiled', { playerName: exiled.name, knownTraits });
    }
  }

  function finishBunkerGame() {
    state.phase = 'gameover';
    state.speechTimer = null;
    state.players.forEach(p => {
      TRAIT_META.forEach(m => {
        p.revealed[m.key] = true;
      });
    });
    const survivors = state.players.filter(p => p.alive);
    const names = survivors.map(s => s.name).join(', ');
    const summary = survivors
      .map(s => `${s.name} (${s.traits.profession}; ${s.traits.health}; багаж: ${s.traits.baggage})`)
      .join(' | ');
    setEvent('gameover');
    setHostLine('gameover', { playerName: names, survivorsSummary: summary });
  }

  function handleMessage(ws, msg) {
    if (!msg || typeof msg.type !== 'string' || !msg.type.startsWith('bunker_')) {
      return false;
    }

    switch (msg.type) {
      case 'bunker_register_tv':
        tvSockets.add(ws);
        ws.send(JSON.stringify({ type: 'bunker_state', state: sanitizeForTV() }));
        return true;

      case 'bunker_register_phone': {
        const existing = msg.playerId ? state.players.find(p => p.id === msg.playerId) : null;
        phoneSockets.set(ws, { playerId: existing ? existing.id : null });
        updateConnections();
        broadcast();
        return true;
      }

      case 'bunker_join': {
        const name = String(msg.name || '').trim().slice(0, 22);
        if (!name) return true;
        const avatar = msg.avatar || AVATARS[state.players.length % AVATARS.length];
        const id = 'bp_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 5);
        const player = {
          id,
          name,
          avatar,
          alive: true,
          connected: true,
          immune: false,
          specialUsed: false,
          traits: {},
          revealed: {},
          special: null
        };
        state.players.push(player);
        phoneSockets.set(ws, { playerId: id });
        updateConnections();
        ws.send(JSON.stringify({ type: 'bunker_joined', playerId: id }));
        setEvent('player_join', { playerId: id });
        setHostLine('player_join', { playerName: name });
        broadcast();
        return true;
      }

      case 'bunker_attach': {
        const p = state.players.find(x => x.id === msg.playerId);
        if (!p) return true;
        phoneSockets.set(ws, { playerId: p.id });
        updateConnections();
        ws.send(JSON.stringify({ type: 'bunker_joined', playerId: p.id }));
        broadcast();
        return true;
      }

      case 'bunker_add_manual': {
        const name = String(msg.name || '').trim().slice(0, 22) || `Игрок ${state.players.length + 1}`;
        const avatar = AVATARS[state.players.length % AVATARS.length];
        const id = 'bp_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 5);
        state.players.push({
          id,
          name,
          avatar,
          alive: true,
          connected: false,
          immune: false,
          specialUsed: false,
          traits: {},
          revealed: {},
          special: null
        });
        setEvent('player_join', { playerId: id });
        setHostLine('player_join', { playerName: name });
        broadcast();
        return true;
      }

      case 'bunker_remove_player': {
        state.players = state.players.filter(p => p.id !== msg.playerId);
        for (const [sock, meta] of phoneSockets.entries()) {
          if (meta.playerId === msg.playerId) {
            meta.playerId = null;
            sock.send(JSON.stringify({ type: 'bunker_kicked' }));
          }
        }
        broadcast();
        return true;
      }

      case 'bunker_start': {
        if (state.players.length < 2) {
          const defaults = ['Игрок 1', 'Игрок 2', 'Игрок 3', 'Игрок 4', 'Игрок 5', 'Игрок 6'];
          while (state.players.length < 6) {
            const idx = state.players.length;
            state.players.push({
              id: 'bp_def_' + (idx + 1),
              name: defaults[idx],
              avatar: AVATARS[idx % AVATARS.length],
              alive: true,
              connected: false,
              immune: false,
              specialUsed: false,
              traits: {},
              revealed: {},
              special: null
            });
          }
        }
        dealCards();
        state.phase = 'playing';
        state.round = 1;
        state.votes = {};
        state.tieCandidates = null;
        state.lastVoteSummary = null;
        setEvent('game_start');
        setHostLine('game_start');
        broadcast();
        return true;
      }

      case 'bunker_reveal_trait': {
        if (state.phase !== 'playing') return true;
        const meta = phoneSockets.get(ws);
        const playerId = msg.playerId || (meta && meta.playerId);
        const player = state.players.find(p => p.id === playerId && p.alive);
        const traitKey = msg.traitKey;
        const tMeta = TRAIT_META.find(m => m.key === traitKey);
        if (!player || !tMeta || player.revealed[traitKey]) return true;

        player.revealed[traitKey] = true;
        setEvent('reveal_trait', { playerId: player.id, traitKey });
        setHostLine('reveal_trait', {
          playerName: player.name,
          traitLabel: tMeta.label,
          traitValue: player.traits[traitKey]
        });
        broadcast();
        return true;
      }

      case 'bunker_use_special': {
        if (state.phase !== 'playing') return true;
        const meta = phoneSockets.get(ws);
        const playerId = msg.playerId || (meta && meta.playerId);
        const player = state.players.find(p => p.id === playerId && p.alive);
        if (!player || player.specialUsed || !player.special) return true;

        const card = player.special;
        const target = msg.targetId
          ? state.players.find(p => p.id === msg.targetId && p.alive && p.id !== player.id)
          : null;

        if (card.needsTarget && !target) return true;

        let detail = '';
        if (card.id === 'heal_self') {
          player.traits.health = 'Идеально здоров (вылечен спецкартой!)';
          player.revealed.health = true;
          detail = 'полностью вылечил здоровье';
        } else if (card.id === 'immunity') {
          player.immune = true;
          detail = 'получил иммунитет на ближайшее голосование';
        } else if (card.id === 'reroll_health') {
          player.traits.health = HEALTHS[Math.floor(Math.random() * HEALTHS.length)];
          player.revealed.health = true;
          detail = `получил новое здоровье: ${player.traits.health}`;
        } else if (card.id === 'swap_prof' && target) {
          const tmp = player.traits.profession;
          player.traits.profession = target.traits.profession;
          target.traits.profession = tmp;
          detail = `поменялся профессией с ${target.name}`;
        } else if (card.id === 'swap_bag' && target) {
          const tmp = player.traits.baggage;
          player.traits.baggage = target.traits.baggage;
          target.traits.baggage = tmp;
          detail = `забрал багаж у ${target.name}`;
        } else if (card.id === 'swap_health' && target) {
          const tmp = player.traits.health;
          player.traits.health = target.traits.health;
          target.traits.health = tmp;
          detail = `подменил анализы и поменялся Здоровьем с ${target.name}`;
        } else if (card.id === 'destroy_bag' && target) {
          target.traits.baggage = 'Пустые руки (багаж уничтожен саботажем!)';
          target.revealed.baggage = true;
          detail = `устроил саботаж и уничтожил багаж игрока ${target.name}`;
        } else if (card.id === 'force_reveal_fact' && target) {
          target.revealed.fact = true;
          detail = `слил компромат и раскрыл Факт игрока ${target.name}: ${target.traits.fact}`;
        } else if (card.id === 'force_reveal_health' && target) {
          target.revealed.health = true;
          detail = `заставил ${target.name} раскрыть здоровье: ${target.traits.health}`;
        }

        player.specialUsed = true;
        setEvent('special_used', { playerId: player.id, cardTitle: card.title });
        setHostLine('special_used', {
          playerName: player.name,
          targetName: target ? target.name : '',
          cardTitle: card.title,
          detail
        });
        broadcast();
        return true;
      }

      case 'bunker_start_speech': {
        const dur = Number(msg.duration) || 35;
        state.speechTimer = {
          endTime: Date.now() + dur * 1000,
          duration: dur,
          speakerName: msg.speakerName || 'Выступление игрока'
        };
        broadcast();
        return true;
      }

      case 'bunker_stop_speech': {
        state.speechTimer = null;
        broadcast();
        return true;
      }

      case 'bunker_start_vote': {
        if (state.phase !== 'playing' && state.phase !== 'vote_result') return true;
        state.phase = 'voting';
        state.votes = {};
        state.speechTimer = null;
        state.tieCandidates = msg.tieIds && msg.tieIds.length > 1 ? msg.tieIds : null;
        state.lastVoteSummary = null;
        setEvent('vote_start');
        setHostLine('vote_start');
        broadcast();
        return true;
      }

      case 'bunker_cast_vote': {
        if (state.phase !== 'voting') return true;
        const meta = phoneSockets.get(ws);
        const voterId = msg.voterId || (meta && meta.playerId);
        const targetId = msg.targetId;
        const voter = state.players.find(p => p.id === voterId && p.alive);
        const target = state.players.find(p => p.id === targetId && p.alive && !p.immune);
        if (!voter || !target || voter.id === target.id) return true;
        if (state.tieCandidates && !state.tieCandidates.includes(target.id)) return true;

        state.votes[voter.id] = target.id;
        setEvent('vote_cast', { voterId: voter.id });

        // Auto-resolve if all online alive players have voted
        const aliveOnline = state.players.filter(p => p.alive && p.connected);
        if (aliveOnline.length > 0 && aliveOnline.every(p => Boolean(state.votes[p.id]))) {
          resolveVoting();
        }
        broadcast();
        return true;
      }

      case 'bunker_finish_vote': {
        if (state.phase !== 'voting') return true;
        resolveVoting();
        broadcast();
        return true;
      }

      case 'bunker_manual_exile': {
        const target = state.players.find(p => p.id === msg.playerId && p.alive);
        if (!target) return true;
        target.alive = false;
        TRAIT_META.forEach(m => {
          target.revealed[m.key] = true;
        });
        state.phase = 'vote_result';
        state.lastVoteSummary = { counts: {}, exiledId: target.id, tieIds: [] };
        setEvent('player_exiled', { playerId: target.id });
        setHostLine('player_exiled', {
          playerName: target.name,
          knownTraits: `${target.traits.profession}, ${target.traits.health}`
        });
        broadcast();
        return true;
      }

      case 'bunker_next_round': {
        const aliveCount = state.players.filter(p => p.alive).length;
        if (aliveCount <= state.bunkerSlots) {
          finishBunkerGame();
        } else {
          state.round++;
          state.phase = 'playing';
          state.votes = {};
          state.tieCandidates = null;
          state.lastVoteSummary = null;
          state.players.forEach(p => {
            p.immune = false; // immunity lasts 1 vote round
          });
          setEvent('round_change');
          setHostLine('banter');
        }
        broadcast();
        return true;
      }

      case 'bunker_finish_now': {
        finishBunkerGame();
        broadcast();
        return true;
      }

      case 'bunker_host_joke': {
        setHostLine('banter');
        broadcast();
        return true;
      }

      case 'bunker_reset': {
        const keepPlayers = state.players.map(p => ({
          id: p.id,
          name: p.name,
          avatar: p.avatar,
          alive: true,
          connected: p.connected,
          immune: false,
          specialUsed: false,
          traits: {},
          revealed: {},
          special: null
        }));
        state = createInitialState();
        state.players = keepPlayers;
        broadcast();
        return true;
      }

      default:
        return false;
    }
  }

  function handleClose(ws) {
    tvSockets.delete(ws);
    if (phoneSockets.has(ws)) {
      phoneSockets.delete(ws);
      updateConnections();
      broadcast();
    }
  }

  return { handleMessage, handleClose };
}

module.exports = { createBunkerController };
