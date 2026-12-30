(() => {
  const garland = document.getElementById('garland');
  for (let i = 0; i < 34; i++) {
    const b = document.createElement('div');
    b.className = 'bulb';
    garland.appendChild(b);
  }

  // Snow & Fireworks Canvas
  const snowCanvas = document.getElementById('snowCanvas');
  const sCtx = snowCanvas.getContext('2d');
  const fxCanvas = document.getElementById('fxCanvas');
  const fxCtx = fxCanvas.getContext('2d');
  let flakes = [];
  let particles = [];
  let fireworksActive = false;
  let lastFw = 0;

  function resize() {
    snowCanvas.width = window.innerWidth;
    snowCanvas.height = window.innerHeight;
    fxCanvas.width = window.innerWidth;
    fxCanvas.height = window.innerHeight;
    if (!flakes.length) {
      for (let i = 0; i < 85; i++) {
        flakes.push({
          x: Math.random() * snowCanvas.width,
          y: Math.random() * snowCanvas.height,
          r: Math.random() * 3 + 1,
          vy: Math.random() * 1 + 0.35,
          dx: Math.random() * 0.5 - 0.25,
          a: Math.random() * 0.6 + 0.2
        });
      }
    }
  }

  function spawnBurst(x, y, count = 65) {
    const colors = ['#ffd166', '#ff4d6d', '#2ee59d', '#4cc9f0', '#c77dff', '#fff'];
    for (let i = 0; i < count; i++) {
      const ang = Math.random() * Math.PI * 2;
      const spd = Math.random() * 7 + 2;
      particles.push({
        x, y,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd - 2,
        g: 0.14,
        sz: Math.random() * 6 + 3,
        c: colors[Math.floor(Math.random() * colors.length)],
        life: 1,
        dec: Math.random() * 0.015 + 0.01
      });
    }
  }

  function tick(ts) {
    sCtx.clearRect(0, 0, snowCanvas.width, snowCanvas.height);
    for (const f of flakes) {
      f.y += f.vy;
      f.x += f.dx + Math.sin(f.y * 0.01) * 0.25;
      if (f.y > snowCanvas.height + 5) { f.y = -5; f.x = Math.random() * snowCanvas.width; }
      sCtx.beginPath();
      sCtx.arc(f.x, f.y, f.r, 0, Math.PI * 2);
      sCtx.fillStyle = `rgba(255,255,255,${f.a})`;
      sCtx.fill();
    }

    if (fireworksActive && ts - lastFw > 780) {
      lastFw = ts;
      spawnBurst(
        Math.random() * fxCanvas.width * 0.7 + fxCanvas.width * 0.15,
        Math.random() * fxCanvas.height * 0.45 + fxCanvas.height * 0.12,
        75
      );
    }

    fxCtx.clearRect(0, 0, fxCanvas.width, fxCanvas.height);
    for (let i = particles.length - 1; i >= 0; i--) {
      const p = particles[i];
      p.x += p.vx; p.y += p.vy; p.vy += p.g; p.life -= p.dec;
      if (p.life <= 0) { particles.splice(i, 1); continue; }
      fxCtx.globalAlpha = Math.max(0, p.life);
      fxCtx.fillStyle = p.c;
      fxCtx.beginPath();
      fxCtx.arc(p.x, p.y, p.sz, 0, Math.PI * 2);
      fxCtx.fill();
    }
    fxCtx.globalAlpha = 1;
    requestAnimationFrame(tick);
  }
  window.addEventListener('resize', resize);
  resize();
  requestAnimationFrame(tick);

  // Server Info + QR
  let serverInfo = { joinUrl: '', qrDataUrl: '', allIPs: [], primaryIP: '' };
  async function fetchInfo(customIp = '') {
    try {
      const q = customIp ? `?game=bunker&ip=${encodeURIComponent(customIp)}` : '?game=bunker';
      const res = await fetch('/api/info' + q);
      serverInfo = await res.json();
      if (serverInfo.joinUrl && window.renderQRDataUrl) {
        serverInfo.qrDataUrl = window.renderQRDataUrl(serverInfo.joinUrl, 260);
      }
      document.getElementById('modalQrImg').src = serverInfo.qrDataUrl || '';
      document.getElementById('modalJoinUrl').textContent = serverInfo.joinUrl || '';
      if (state && state.phase === 'lobby') render();
    } catch {}
  }
  fetchInfo();

  // WebSocket
  let ws;
  let state = null;
  let lastEventId = 0;
  let lastHostId = 0;
  let twTimer = null;

  const badge = document.getElementById('connectionBadge');

  function connect() {
    const proto = location.protocol === 'https:' ? 'wss' : 'ws';
    ws = new WebSocket(`${proto}://${location.host}`);
    ws.onopen = () => {
      badge.textContent = '🟢 Сервер активен • Игроки подключаются по Wi-Fi';
      ws.send(JSON.stringify({ type: 'bunker_register_tv' }));
    };
    ws.onmessage = ev => {
      const msg = JSON.parse(ev.data);
      if (msg.type === 'bunker_state') {
        state = msg.state;
        handleEvents();
        render();
      }
    };
    ws.onclose = () => {
      badge.textContent = '🔴 Переподключение…';
      setTimeout(connect, 1500);
    };
  }
  connect();

  function send(obj) {
    if (ws && ws.readyState === 1) ws.send(JSON.stringify(obj));
  }

  const MOODS = {
    happy: '✨', excited: '🚨', thinking: '🤔', surprised: '😲',
    celebrate: '🎆', fire: '🔥', cheeky: '😏', laugh: '😂', troll: '😈'
  };

  function showHost(msg) {
    document.getElementById('hostMood').textContent = MOODS[msg.mood] || '✨';
    const el = document.getElementById('hostText');
    if (twTimer) clearInterval(twTimer);
    const full = msg.text || '';
    let i = 0;
    el.textContent = '';
    twTimer = setInterval(() => {
      i += 2;
      el.textContent = full.slice(0, i);
      if (i >= full.length) {
        el.textContent = full;
        clearInterval(twTimer);
      }
    }, 18);
    window.SFX.speak(full);
  }

  function triggerShake() {
    const root = document.getElementById('appRoot');
    root.classList.remove('shake');
    void root.offsetWidth;
    root.classList.add('shake');
  }

  function handleEvents() {
    if (state.hostMessage && state.hostMessage.id !== lastHostId) {
      lastHostId = state.hostMessage.id;
      showHost(state.hostMessage);
    }
    fireworksActive = state.phase === 'gameover';
    const ev = state.lastEvent;
    if (ev && ev.id !== lastEventId) {
      lastEventId = ev.id;
      switch (ev.type) {
        case 'player_join': window.SFX.playJoin(); break;
        case 'game_start': window.SFX.playFanfare(); break;
        case 'reveal_trait': window.SFX.playQuestionOpen(); break;
        case 'special_used':
          window.SFX.playCat();
          spawnBurst(window.innerWidth * 0.5, window.innerHeight * 0.45, 55);
          break;
        case 'vote_start': window.SFX.playBuzz(); break;
        case 'vote_cast': window.SFX.playTick(); break;
        case 'player_exiled':
          window.SFX.playWrong();
          triggerShake();
          break;
        case 'gameover':
          window.SFX.playFanfare();
          spawnBurst(window.innerWidth * 0.3, window.innerHeight * 0.35, 90);
          spawnBurst(window.innerWidth * 0.7, window.innerHeight * 0.35, 90);
          break;
      }
    }
  }

  // Controls
  document.getElementById('btnSpeechTimer').onclick = () => {
    if (state && state.speechTimer) send({ type: 'bunker_stop_speech' });
    else send({ type: 'bunker_start_speech', duration: 35 });
  };
  document.getElementById('btnVote').onclick = () => {
    if (state && state.phase === 'playing') send({ type: 'bunker_start_vote' });
  };
  document.getElementById('btnJoke').onclick = () => send({ type: 'bunker_host_joke' });

  const btnSfx = document.getElementById('btnSfx');
  btnSfx.onclick = () => {
    window.SFX.enabled = !window.SFX.enabled;
    btnSfx.classList.toggle('active', window.SFX.enabled);
    btnSfx.textContent = window.SFX.enabled ? '🔊 Звук' : '🔇 Без звука';
  };
  const btnVoice = document.getElementById('btnVoice');
  btnVoice.onclick = () => {
    window.SFX.voiceEnabled = !window.SFX.voiceEnabled;
    btnVoice.classList.toggle('active', window.SFX.voiceEnabled);
    btnVoice.textContent = window.SFX.voiceEnabled ? '🗣️ Голос: вкл' : '🗣️ Голос: выкл';
    if (window.SFX.voiceEnabled && state && state.hostMessage) window.SFX.speak(state.hostMessage.text);
    else if ('speechSynthesis' in window) window.speechSynthesis.cancel();
  };

  const qrOverlay = document.getElementById('qrOverlay');
  document.getElementById('btnQrModal').onclick = () => { qrOverlay.style.display = 'flex'; };
  document.getElementById('btnCloseQrModal').onclick = () => { qrOverlay.style.display = 'none'; };

  document.getElementById('btnFullscreen').onclick = () => {
    if (!document.fullscreenElement) document.documentElement.requestFullscreen().catch(() => {});
    else document.exitFullscreen().catch(() => {});
  };

  // Speech timer display updater
  setInterval(() => {
    const el = document.getElementById('speechTimerBadge');
    if (!el || !state || !state.speechTimer) return;
    const rem = Math.max(0, Math.ceil((state.speechTimer.endTime - Date.now()) / 1000));
    el.textContent = rem > 0 ? `⏱️ Речь: ${rem} сек` : '⏱️ Время вышло!';
    if (rem === 0) el.style.color = 'var(--red)';
  }, 200);

  function esc(s) {
    return String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  }

  function render() {
    if (!state) return;
    const stage = document.getElementById('stage');
    const footer = document.getElementById('footerBar');

    document.getElementById('btnVote').style.display = state.phase === 'playing' ? '' : 'none';
    document.getElementById('btnSpeechTimer').style.display = state.phase === 'playing' ? '' : 'none';

    if (state.phase === 'lobby') {
      footer.innerHTML = '';
      const ipOptions = (serverInfo.allIPs || [])
        .map(i => `<option value="${esc(i.address)}" ${i.address === serverInfo.primaryIP ? 'selected' : ''}>${esc(i.name)} (${esc(i.address)})</option>`)
        .join('');

      const listHtml = state.players.length
        ? state.players.map(p => `
            <div class="lobby-team-card">
              <div class="avatar">${esc(p.avatar)}</div>
              <div>
                <div class="name">${esc(p.name)}</div>
                <div class="status">${p.connected ? '📱 Телефон онлайн' : '💻 Добавлен с ПК'}</div>
              </div>
              <button class="del-btn" data-del="${esc(p.id)}">✕</button>
            </div>`).join('')
        : `<div style="grid-column:1/-1; color:var(--muted); font-size:18px; padding:20px 0;">
            Каждый игрок (6 человек) сканирует QR-код со своего телефона и получает тайную карточку выжившего! 👇
          </div>`;

      stage.innerHTML = `
        <div class="lobby-grid">
          <div class="glass-panel qr-panel">
            <div style="font-size:20px; font-weight:800;">📱 Вход в Бункер</div>
            <div class="qr-box">
              ${serverInfo.qrDataUrl ? `<img src="${serverInfo.qrDataUrl}" alt="QR" />` : '<div style="width:230px;height:230px;color:#000;display:flex;align-items:center;justify-content:center;">QR…</div>'}
            </div>
            <div class="join-url">${esc(serverInfo.joinUrl || '…')}</div>
            <div style="font-size:13px; color:var(--muted);">Все телефоны и ноутбук — в одном Wi-Fi</div>
            ${ipOptions ? `<select class="ip-select" id="ipSelect">${ipOptions}</select>` : ''}
          </div>

          <div class="glass-panel lobby-teams-panel">
            <div>
              <div class="lobby-title">☢️ Игроки у входа (${state.players.length})</div>
              <div style="color:var(--muted); font-size:14px; margin-top:4px;">
                Мест в бункере: ровно половина (${Math.max(1, Math.floor((state.players.length || 6) / 2))}) • Тайные карты + Спецкарты + Голосование
              </div>
            </div>
            <div class="lobby-teams-list">${listHtml}</div>
            <div class="lobby-actions">
              <div class="add-team-row">
                <input class="input" id="manualName" placeholder="Добавить игрока с ПК…" maxlength="20" />
                <button class="btn" id="btnAddManual">+ Игрок</button>
              </div>
              <button class="btn btn-gold btn-lg" id="btnStartBunker">☢️ РАЗДАТЬ КАРТЫ!</button>
            </div>
          </div>
        </div>
      `;

      const ipSel = document.getElementById('ipSelect');
      if (ipSel) ipSel.onchange = () => fetchInfo(ipSel.value);
      stage.querySelectorAll('[data-del]').forEach(b => {
        b.onclick = () => send({ type: 'bunker_remove_player', playerId: b.dataset.del });
      });
      document.getElementById('btnAddManual').onclick = () => {
        const inp = document.getElementById('manualName');
        if (inp.value.trim()) {
          send({ type: 'bunker_add_manual', name: inp.value.trim() });
          inp.value = '';
        }
      };
      document.getElementById('manualName').onkeydown = e => {
        if (e.key === 'Enter') document.getElementById('btnAddManual').click();
      };
      document.getElementById('btnStartBunker').onclick = () => send({ type: 'bunker_start' });
      return;
    }

    // --- PLAYING / VOTING / VOTE_RESULT / GAMEOVER ---
    const aliveCount = state.players.filter(p => p.alive).length;
    const cardsHtml = state.players.map(p => {
      const traitsHtml = state.traitMeta.map(m => {
        const t = p.traits[m.key];
        const isRev = t && (t.revealed || state.phase === 'gameover');
        return `
          <div class="trait-row ${isRev ? 'revealed' : 'hidden'}" ${!isRev && p.alive && state.phase === 'playing' ? `data-rev-p="${esc(p.id)}" data-rev-k="${esc(m.key)}"` : ''}>
            <span class="t-ic">${m.icon}</span>
            <span class="t-lbl">${m.label}</span>
            <span class="t-val">${isRev ? esc(t.value) : '🔒 Скрыто'}</span>
          </div>`;
      }).join('');

      let statusTag = '';
      if (p.immune && p.alive) statusTag += `<span class="mini-tag shield">🛡️ Иммунитет</span>`;
      if (state.phase === 'voting' && p.alive) {
        statusTag += p.hasVoted
          ? `<span class="mini-tag voted">✅ Голос</span>`
          : `<span class="mini-tag waiting">⏳ Думает</span>`;
      }

      const cardCls = [
        'p-card',
        !p.alive ? 'exiled' : '',
        state.phase === 'gameover' && p.alive ? 'survivor-win' : ''
      ].join(' ');

      return `
        <div class="${cardCls}">
          ${!p.alive ? '<div class="exiled-stamp">ИЗГНАН</div>' : ''}
          <div class="p-card-head">
            <span class="av">${esc(p.avatar)}</span>
            <span class="nm">${esc(p.name)}</span>
            <div class="p-badges">${statusTag}</div>
          </div>
          <div class="traits-list">${traitsHtml}</div>
        </div>
      `;
    }).join('');

    let overlayHtml = '';

    if (state.phase === 'voting') {
      const alivePlayers = state.players.filter(p => p.alive);
      const votedCount = alivePlayers.filter(p => p.hasVoted).length;
      overlayHtml = `
        <div class="vote-modal">
          <div class="question-card" style="max-width:760px;">
            <div style="font-size:34px; font-weight:900; color:var(--red);">🗳️ ТАЙНОЕ ГОЛОСОВАНИЕ • РАУНД ${state.round}</div>
            <div style="font-size:20px; color:var(--muted);">
              ${state.tieCandidates ? 'ПЕРЕГОЛОСОВАНИЕ между лидерами! ' : ''}Выберите на телефоне, кто НЕ попадёт в бункер!
            </div>
            <div style="font-size:26px; font-weight:800; color:var(--gold-bright);">
              Проголосовало: ${votedCount} из ${alivePlayers.length}
            </div>
            <div style="display:flex; gap:10px; flex-wrap:wrap; justify-content:center;">
              ${alivePlayers.map(p => `
                <div class="mini-tag ${p.hasVoted ? 'voted' : 'waiting'}" style="font-size:16px; padding:8px 14px;">
                  ${esc(p.avatar)} ${esc(p.name)} ${p.hasVoted ? '✅' : '⏳'}
                </div>`).join('')}
            </div>
            <div class="q-actions">
              <button class="btn btn-gold btn-lg" id="btnFinishVote">👁️ Подвести итоги голосования</button>
            </div>
          </div>
        </div>
      `;
    } else if (state.phase === 'vote_result' && state.lastVoteSummary) {
      const sum = state.lastVoteSummary;
      const maxV = Math.max(1, ...Object.values(sum.counts || { a: 1 }));
      const exiled = sum.exiledId ? state.players.find(p => p.id === sum.exiledId) : null;
      const isTie = !exiled && sum.tieIds && sum.tieIds.length > 0;
      const canFinish = state.players.filter(p => p.alive).length <= state.bunkerSlots;

      const barsHtml = state.players
        .filter(p => sum.counts && sum.counts[p.id] !== undefined)
        .sort((a, b) => (sum.counts[b.id] || 0) - (sum.counts[a.id] || 0))
        .map(p => {
          const v = sum.counts[p.id] || 0;
          const pct = Math.round((v / maxV) * 100);
          return `
            <div class="vote-bar-row">
              <div style="text-align:left;">${esc(p.avatar)} ${esc(p.name)}</div>
              <div class="vote-track"><div class="vote-fill" style="width:${pct}%;"></div></div>
              <div style="color:var(--gold-bright);">${v}</div>
            </div>`;
        }).join('');

      overlayHtml = `
        <div class="vote-modal">
          <div class="question-card" style="max-width:820px;">
            ${
              exiled
                ? `<div style="font-size:36px; font-weight:900; color:var(--red);">❌ ИЗГНАН: ${esc(exiled.avatar)} ${esc(exiled.name)}</div>
                   <div style="font-size:18px; color:var(--muted);">Все скрытые карты ${esc(exiled.name)} раскрыты на табло!</div>`
                : `<div style="font-size:36px; font-weight:900; color:var(--gold);">⚖️ НИЧЬЯ! Голоса разделились</div>`
            }
            <div class="vote-bars">${barsHtml}</div>
            <div class="q-actions">
              ${
                isTie
                  ? `<button class="btn btn-gold btn-lg" id="btnRevote">🔄 Переголосование</button>`
                  : canFinish
                    ? `<button class="btn btn-green btn-lg" id="btnNextRound">🏆 Открыть все карты и ФИНАЛ!</button>`
                    : `<button class="btn btn-gold btn-lg" id="btnNextRound">➡️ Следующий раунд</button>`
              }
            </div>
          </div>
        </div>
      `;
    }

    stage.innerHTML = `
      <div class="bunker-stage">
        <div class="scenario-strip">
          <div class="scenario-box">
            <h3>${esc(state.catastrophe.title)}</h3>
            <p>${esc(state.catastrophe.desc)}</p>
          </div>
          <div class="scenario-box">
            <h3>🛡️ ${esc(state.bunker.title)} (${esc(state.bunker.size)})</h3>
            <p><b>Запасы:</b> ${esc(state.bunker.supplies)}. <b>Фишка:</b> ${esc(state.bunker.feature)}</p>
          </div>
          <div class="slots-badge">
            <div class="big">${aliveCount} → ${state.bunkerSlots}</div>
            <div class="lbl">${state.phase === 'gameover' ? 'ВЫЖИЛИ В БУНКЕРЕ!' : `РАУНД ${state.round} • МЕСТ: ${state.bunkerSlots}`}</div>
          </div>
        </div>

        <div class="players-grid">${cardsHtml}</div>
      </div>
      ${overlayHtml}
    `;

    footer.innerHTML = `
      <div class="bunker-footer-bar">
        <div style="font-size:15px; color:var(--muted);">
          ${
            state.phase === 'gameover'
              ? '🎆 Двери бункера закрыты! Все карты выживших раскрыты.'
              : '💡 Игроки раскрывают по 1–2 карты на телефоне → защищают себя → голосование!'
          }
        </div>
        <div style="display:flex; gap:10px; align-items:center;">
          ${state.speechTimer ? `<span id="speechTimerBadge" style="font-size:18px; font-weight:900; color:var(--gold-bright);">⏱️ Речь…</span>` : ''}
          ${state.phase === 'playing' ? `<button class="btn btn-red" id="btnFootVote">🗳️ Голосование</button>` : ''}
          ${state.phase === 'playing' ? `<button class="btn" id="btnFinishEarly">🏆 Финал</button>` : ''}
          ${state.phase === 'gameover' ? `<button class="btn btn-gold" id="btnResetBunker">🔄 Новая партия</button>` : ''}
        </div>
      </div>
    `;

    // Bind trait manual reveal clicks on TV (helpful fallback)
    stage.querySelectorAll('[data-rev-p]').forEach(el => {
      el.onclick = () => send({ type: 'bunker_reveal_trait', playerId: el.dataset.revP, traitKey: el.dataset.revK });
    });

    const btnFinishVote = document.getElementById('btnFinishVote');
    if (btnFinishVote) btnFinishVote.onclick = () => send({ type: 'bunker_finish_vote' });

    const btnRevote = document.getElementById('btnRevote');
    if (btnRevote) btnRevote.onclick = () => send({ type: 'bunker_start_vote', tieIds: state.lastVoteSummary.tieIds });

    const btnNextRound = document.getElementById('btnNextRound');
    if (btnNextRound) btnNextRound.onclick = () => send({ type: 'bunker_next_round' });

    const btnFootVote = document.getElementById('btnFootVote');
    if (btnFootVote) btnFootVote.onclick = () => send({ type: 'bunker_start_vote' });

    const btnFinishEarly = document.getElementById('btnFinishEarly');
    if (btnFinishEarly) btnFinishEarly.onclick = () => {
      if (confirm('Завершить игру и открыть все карты выживших?')) send({ type: 'bunker_finish_now' });
    };

    const btnResetBunker = document.getElementById('btnResetBunker');
    if (btnResetBunker) btnResetBunker.onclick = () => send({ type: 'bunker_reset' });
  }
})();
