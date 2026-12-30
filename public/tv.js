(() => {
  // Build festive garland
  const garland = document.getElementById('garland');
  for (let i = 0; i < 34; i++) {
    const b = document.createElement('div');
    b.className = 'bulb';
    garland.appendChild(b);
  }

  // --- Snowfall Canvas ---
  const snowCanvas = document.getElementById('snowCanvas');
  const sCtx = snowCanvas.getContext('2d');
  let flakes = [];

  function resizeCanvases() {
    snowCanvas.width = window.innerWidth;
    snowCanvas.height = window.innerHeight;
    fxCanvas.width = window.innerWidth;
    fxCanvas.height = window.innerHeight;
    if (flakes.length === 0) {
      for (let i = 0; i < 95; i++) {
        flakes.push({
          x: Math.random() * snowCanvas.width,
          y: Math.random() * snowCanvas.height,
          r: Math.random() * 3.2 + 1,
          speedY: Math.random() * 1.1 + 0.35,
          drift: Math.random() * 0.6 - 0.3,
          alpha: Math.random() * 0.65 + 0.25
        });
      }
    }
  }

  // --- Confetti & Fireworks Canvas ---
  const fxCanvas = document.getElementById('fxCanvas');
  const fxCtx = fxCanvas.getContext('2d');
  let particles = [];
  let fireworksActive = false;
  let lastFireworkTime = 0;

  function spawnBurst(x, y, count = 65) {
    const colors = ['#ffd166', '#ff4d6d', '#2ee59d', '#4cc9f0', '#c77dff', '#ffffff'];
    for (let i = 0; i < count; i++) {
      const angle = Math.random() * Math.PI * 2;
      const speed = Math.random() * 7 + 2;
      particles.push({
        x,
        y,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed - 2,
        gravity: 0.14,
        size: Math.random() * 6 + 3,
        color: colors[Math.floor(Math.random() * colors.length)],
        life: 1,
        decay: Math.random() * 0.015 + 0.01
      });
    }
  }

  function animateVisuals(ts) {
    // Snow
    sCtx.clearRect(0, 0, snowCanvas.width, snowCanvas.height);
    for (const f of flakes) {
      f.y += f.speedY;
      f.x += f.drift + Math.sin(f.y * 0.01) * 0.3;
      if (f.y > snowCanvas.height + 5) {
        f.y = -5;
        f.x = Math.random() * snowCanvas.width;
      }
      if (f.x > snowCanvas.width) f.x = 0;
      if (f.x < 0) f.x = snowCanvas.width;
      sCtx.beginPath();
      sCtx.arc(f.x, f.y, f.r, 0, Math.PI * 2);
      sCtx.fillStyle = `rgba(255,255,255,${f.alpha})`;
      sCtx.fill();
    }

    // Fireworks in gameover
    if (fireworksActive && ts - lastFireworkTime > 750) {
      lastFireworkTime = ts;
      spawnBurst(
        Math.random() * fxCanvas.width * 0.7 + fxCanvas.width * 0.15,
        Math.random() * fxCanvas.height * 0.45 + fxCanvas.height * 0.12,
        75
      );
    }

    // Particles
    if (particles.length > 0) {
      fxCtx.clearRect(0, 0, fxCanvas.width, fxCanvas.height);
      for (let i = particles.length - 1; i >= 0; i--) {
        const p = particles[i];
        p.x += p.vx;
        p.y += p.vy;
        p.vy += p.gravity;
        p.life -= p.decay;
        if (p.life <= 0) {
          particles.splice(i, 1);
          continue;
        }
        fxCtx.globalAlpha = Math.max(0, p.life);
        fxCtx.fillStyle = p.color;
        fxCtx.beginPath();
        fxCtx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
        fxCtx.fill();
      }
      fxCtx.globalAlpha = 1;
    } else {
      fxCtx.clearRect(0, 0, fxCanvas.width, fxCanvas.height);
    }

    requestAnimationFrame(animateVisuals);
  }

  window.addEventListener('resize', resizeCanvases);
  resizeCanvases();
  requestAnimationFrame(animateVisuals);

  // --- Network Info & QR ---
  let serverInfo = { joinUrl: '', qrDataUrl: '', allIPs: [], primaryIP: '' };

  async function fetchServerInfo(customIp = '') {
    try {
      const q = customIp ? `?game=svoya&ip=${encodeURIComponent(customIp)}` : '?game=svoya';
      const res = await fetch('/api/info' + q);
      serverInfo = await res.json();
      if (serverInfo.joinUrl && window.renderQRDataUrl) {
        serverInfo.qrDataUrl = window.renderQRDataUrl(serverInfo.joinUrl, 260);
      }
      document.getElementById('modalQrImg').src = serverInfo.qrDataUrl || '';
      document.getElementById('modalJoinUrl').textContent = serverInfo.joinUrl || '';
      if (state && state.phase === 'lobby') renderStage();
    } catch {}
  }
  fetchServerInfo();

  // --- WebSocket ---
  let ws;
  let state = null;
  let lastEventId = 0;
  let lastHostMsgId = 0;
  let typewriterTimer = null;

  const badge = document.getElementById('connectionBadge');

  function connectWS() {
    const proto = location.protocol === 'https:' ? 'wss' : 'ws';
    ws = new WebSocket(`${proto}://${location.host}`);

    ws.onopen = () => {
      badge.textContent = '🟢 Сервер активен • Подключайте телефоны по Wi-Fi';
      ws.send(JSON.stringify({ type: 'register_tv' }));
    };

    ws.onmessage = ev => {
      const msg = JSON.parse(ev.data);
      if (msg.type === 'state') {
        state = msg.state;
        handleEventsAndHost();
        renderAll();
      }
    };

    ws.onclose = () => {
      badge.textContent = '🔴 Переподключение к серверу…';
      setTimeout(connectWS, 1500);
    };
  }
  connectWS();

  function send(payload) {
    if (ws && ws.readyState === 1) {
      ws.send(JSON.stringify(payload));
    }
  }

  // --- Host Mood & Typewriter ---
  const MOOD_EMOJI = {
    happy: '✨',
    excited: '🎉',
    thinking: '🤔',
    surprised: '😲',
    celebrate: '🥳',
    fire: '🔥',
    cheeky: '😏',
    laugh: '😂',
    troll: '😈',
    shrug: '🤷'
  };

  function showHostMessage(msg) {
    const moodEl = document.getElementById('hostMood');
    const textEl = document.getElementById('hostText');
    moodEl.textContent = MOOD_EMOJI[msg.mood] || '✨';

    if (typewriterTimer) clearInterval(typewriterTimer);
    const full = msg.text || '';
    let i = 0;
    textEl.textContent = '';
    typewriterTimer = setInterval(() => {
      i += 2;
      textEl.textContent = full.slice(0, i);
      if (i >= full.length) {
        textEl.textContent = full;
        clearInterval(typewriterTimer);
      }
    }, 18);

    window.SFX.speak(full);
  }

  function showFloatDelta(delta) {
    const el = document.createElement('div');
    el.className = 'float-delta ' + (delta >= 0 ? 'pos' : 'neg');
    el.textContent = (delta >= 0 ? '+' : '') + delta;
    document.body.appendChild(el);
    setTimeout(() => el.remove(), 1350);
  }

  function triggerShake() {
    const root = document.getElementById('appRoot');
    root.classList.remove('shake');
    void root.offsetWidth;
    root.classList.add('shake');
  }

  function handleEventsAndHost() {
    if (state.hostMessage && state.hostMessage.id !== lastHostMsgId) {
      lastHostMsgId = state.hostMessage.id;
      showHostMessage(state.hostMessage);
    }

    fireworksActive = state.phase === 'gameover';

    const ev = state.lastEvent;
    if (ev && ev.id !== lastEventId) {
      lastEventId = ev.id;
      switch (ev.type) {
        case 'team_join':
          window.SFX.playJoin();
          break;
        case 'question_open':
          window.SFX.playQuestionOpen();
          break;
        case 'buzz':
          window.SFX.playBuzz();
          break;
        case 'correct':
          window.SFX.playCorrect();
          if (ev.delta) showFloatDelta(ev.delta);
          spawnBurst(window.innerWidth * 0.5, window.innerHeight * 0.45, 70);
          break;
        case 'wrong':
          window.SFX.playWrong();
          if (ev.delta) showFloatDelta(ev.delta);
          triggerShake();
          break;
        case 'cat_in_bag':
          window.SFX.playCat();
          break;
        case 'game_start':
        case 'round_change':
        case 'final_start':
        case 'gameover':
          window.SFX.playFanfare();
          if (ev.type === 'gameover') {
            spawnBurst(window.innerWidth * 0.3, window.innerHeight * 0.35, 90);
            spawnBurst(window.innerWidth * 0.7, window.innerHeight * 0.35, 90);
          }
          break;
      }
    }
  }

  // --- Controls ---
  document.getElementById('btnRound1').onclick = () => send({ type: 'switch_round', roundIndex: 0 });
  document.getElementById('btnRound2').onclick = () => send({ type: 'switch_round', roundIndex: 1 });
  document.getElementById('btnFinal').onclick = () => {
    if (confirm('Перейти к Супер-финалу со ставками?')) send({ type: 'go_to_final' });
  };
  document.getElementById('btnJoke').onclick = () => send({ type: 'host_joke' });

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
    if (window.SFX.voiceEnabled && state && state.hostMessage) {
      window.SFX.speak(state.hostMessage.text);
    } else if ('speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
  };

  const qrOverlay = document.getElementById('qrOverlay');
  document.getElementById('btnQrModal').onclick = () => {
    qrOverlay.style.display = 'flex';
  };
  document.getElementById('btnCloseQrModal').onclick = () => {
    qrOverlay.style.display = 'none';
  };

  document.getElementById('btnFullscreen').onclick = () => {
    if (!document.fullscreenElement) {
      document.documentElement.requestFullscreen().catch(() => {});
    } else {
      document.exitFullscreen().catch(() => {});
    }
  };

  // --- Timer Ticker ---
  setInterval(() => {
    if (!state || !state.timer) return;
    const fill = document.getElementById('timerFill');
    const lbl = document.getElementById('timerText');
    if (!fill) return;
    const remMs = Math.max(0, state.timer.endTime - Date.now());
    const pct = Math.min(100, (remMs / (state.timer.duration * 1000)) * 100);
    fill.style.width = pct + '%';
    if (lbl) {
      const sec = Math.ceil(remMs / 1000);
      lbl.textContent = `${state.timer.label} • ${sec} сек`;
    }
  }, 120);

  // --- Rendering ---
  function renderAll() {
    if (!state) return;
    document.getElementById('btnRound1').classList.toggle('active', state.phase === 'board' && state.roundIndex === 0);
    document.getElementById('btnRound2').classList.toggle('active', state.phase === 'board' && state.roundIndex === 1);
    document.getElementById('btnFinal').classList.toggle('active', state.phase.startsWith('final'));
    renderStage();
    renderScoreboard();
  }

  function esc(str) {
    return String(str ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;');
  }

  function renderStage() {
    const stage = document.getElementById('stage');

    if (state.phase === 'lobby') {
      const ipOptions = (serverInfo.allIPs || [])
        .map(i => `<option value="${esc(i.address)}" ${i.address === serverInfo.primaryIP ? 'selected' : ''}>${esc(i.name)} (${esc(i.address)})</option>`)
        .join('');

      const teamsHtml = state.teams.length
        ? state.teams
            .map(
              t => `
          <div class="lobby-team-card">
            <div class="avatar">${esc(t.avatar)}</div>
            <div>
              <div class="name">${esc(t.name)}</div>
              <div class="status">${t.connected ? '📱 Телефон подключён' : '💻 Без телефона (с ПК)'}</div>
            </div>
            <button class="del-btn" data-del="${esc(t.id)}" title="Удалить команду">✕</button>
          </div>`
            )
            .join('')
        : `<div style="grid-column:1/-1; color:var(--muted); font-size:18px; padding:24px 0;">
            Ждём 3 команды по 2 человека! Сканируйте QR-код камерой телефона или добавьте команду кнопкой ниже 👇
          </div>`;

      stage.innerHTML = `
        <div class="lobby-grid">
          <div class="glass-panel qr-panel">
            <div style="font-size:20px; font-weight:800;">📱 Подключайте телефоны!</div>
            <div class="qr-box">
              ${serverInfo.qrDataUrl ? `<img src="${serverInfo.qrDataUrl}" alt="QR" />` : '<div style="width:230px;height:230px;display:flex;align-items:center;justify-content:center;color:#000;">Генерация QR…</div>'}
            </div>
            <div class="join-url">${esc(serverInfo.joinUrl || 'Загрузка адреса…')}</div>
            <div style="font-size:13px; color:var(--muted);">Телефоны и ноутбук должны быть в одном Wi-Fi</div>
            ${ipOptions ? `<select class="ip-select" id="ipSelect">${ipOptions}</select>` : ''}
          </div>

          <div class="glass-panel lobby-teams-panel">
            <div>
              <div class="lobby-title">🎄 Команды за столом (${state.teams.length})</div>
              <div style="color:var(--muted); font-size:14px; margin-top:4px;">2 раунда (60 вопросов) + Кот в мешке + Супер-финал</div>
            </div>

            <div class="lobby-teams-list">${teamsHtml}</div>

            <div class="lobby-actions">
              <div class="add-team-row">
                <input class="input" id="manualTeamInput" placeholder="Добавить команду с ПК…" maxlength="24" />
                <button class="btn" id="btnAddManual">+ Добавить</button>
              </div>
              <button class="btn btn-gold btn-lg" id="btnStartGame">🎄 НАЧАТЬ ИГРУ!</button>
            </div>
          </div>
        </div>
      `;

      const ipSel = document.getElementById('ipSelect');
      if (ipSel) {
        ipSel.onchange = () => fetchServerInfo(ipSel.value);
      }
      stage.querySelectorAll('[data-del]').forEach(btn => {
        btn.onclick = () => send({ type: 'remove_team', teamId: btn.dataset.del });
      });
      document.getElementById('btnAddManual').onclick = () => {
        const inp = document.getElementById('manualTeamInput');
        if (inp.value.trim()) {
          send({ type: 'add_team_manual', name: inp.value.trim() });
          inp.value = '';
        }
      };
      document.getElementById('manualTeamInput').onkeydown = e => {
        if (e.key === 'Enter') document.getElementById('btnAddManual').click();
      };
      document.getElementById('btnStartGame').onclick = () => send({ type: 'start_game' });
      return;
    }

    if (state.phase === 'board' && state.round) {
      const rowsHtml = state.round.categories
        .map(
          (cat, ci) => `
          <div class="jeopardy-row">
            <div class="cat-cell">
              <span class="cat-icon">${esc(cat.icon)}</span>
              <span>${esc(cat.title)}</span>
            </div>
            ${cat.questions
              .map(
                (q, qi) => `
                <button class="q-tile ${q.answered ? 'answered' : ''}" data-c="${ci}" data-q="${qi}" ${q.answered ? 'disabled' : ''}>
                  ${q.answered ? '❄️' : q.points}
                </button>`
              )
              .join('')}
          </div>`
        )
        .join('');

      stage.innerHTML = `
        <div class="board-wrap">
          <div class="round-banner">
            <h2>${esc(state.round.title)}</h2>
            <span>${esc(state.round.subtitle)}</span>
          </div>
          <div class="jeopardy-grid">${rowsHtml}</div>
        </div>
      `;

      stage.querySelectorAll('.q-tile:not(.answered)').forEach(tile => {
        tile.onclick = () =>
          send({
            type: 'select_question',
            catIndex: Number(tile.dataset.c),
            qIndex: Number(tile.dataset.q)
          });
      });
      return;
    }

    if (state.phase === 'cat_transfer' && state.currentQuestion) {
      const picker = state.teams.find(t => t.id === state.activeTeamId);
      const targets = state.teams.filter(t => t.id !== state.activeTeamId);
      stage.innerHTML = `
        <div class="question-card">
          <div class="cat-emoji">🐱🎁</div>
          <div style="font-size:38px; font-weight:900; color:var(--gold);">КОТ В МЕШКЕ за ${state.currentQuestion.points}!</div>
          <div style="font-size:22px; color:var(--muted);">
            Команда <b>${esc(picker ? picker.name : '')}</b> должна отдать этот вопрос соперникам! Кому подарим?
          </div>
          <div class="cat-targets">
            ${targets
              .map(
                t => `<button class="btn btn-gold btn-lg" data-cat-target="${esc(t.id)}">${esc(t.avatar)} ${esc(t.name)}</button>`
              )
              .join('')}
          </div>
        </div>
      `;
      stage.querySelectorAll('[data-cat-target]').forEach(btn => {
        btn.onclick = () => send({ type: 'assign_cat_team', teamId: btn.dataset.catTarget });
      });
      return;
    }

    if (state.phase === 'question' && state.currentQuestion) {
      const q = state.currentQuestion;
      const buzzedTeam = state.teams.find(t => t.id === state.buzz.buzzedTeamId);

      let bannerHtml = '';
      if (buzzedTeam) {
        bannerHtml = `<div class="buzz-banner buzzed">⚡ Отвечает: ${esc(buzzedTeam.avatar)} ${esc(buzzedTeam.name)}!</div>`;
      } else if (state.buzz.open) {
        bannerHtml = `<div class="buzz-banner open">🔔 ${state.buzz.isSteal ? 'ПЕРЕХВАТ! ' : ''}Жмите кнопку на телефоне!</div>`;
      }

      const manualBuzzHtml =
        state.buzz.open
          ? `<div class="manual-buzz-row">
              <span style="font-size:13px; color:var(--muted); align-self:center;">Или нажмите за команду с ПК:</span>
              ${state.teams
                .filter(t => !state.buzz.lockedOutTeamIds.includes(t.id))
                .map(t => `<button class="btn" data-mbuzz="${esc(t.id)}">${esc(t.avatar)} ${esc(t.name)}</button>`)
                .join('')}
            </div>`
          : '';

      const answerHtml = state.buzz.answerRevealed
        ? `<div class="answer-box">
            <div class="ans-label">Правильный ответ</div>
            <div class="ans-main">${esc(q.answer)}</div>
            ${q.note ? `<div class="ans-note">${esc(q.note)}</div>` : ''}
          </div>`
        : '';

      let actionsHtml = '';
      if (buzzedTeam) {
        actionsHtml = `
          ${!state.buzz.answerRevealed ? `<button class="btn btn-gold btn-lg" id="btnReveal">👁️ Показать ответ</button>` : ''}
          <button class="btn btn-green btn-lg" id="btnCorrect">✅ Верно (+${q.points})</button>
          <button class="btn btn-red btn-lg" id="btnWrong">❌ Неверно (−${q.points})</button>
        `;
      } else if (!state.buzz.answerRevealed) {
        actionsHtml = `<button class="btn btn-gold" id="btnReveal">👁️ Показать ответ (никто не знает)</button>`;
      } else {
        actionsHtml = `<button class="btn btn-gold btn-lg" id="btnNextQ">➡️ Вернуться к табло</button>`;
      }

      // If answer was revealed after a correct answer, allow quick return to board
      if (state.buzz.answerRevealed && buzzedTeam) {
        actionsHtml += `<button class="btn btn-lg" id="btnNextQ">➡️ К табло</button>`;
      }

      stage.innerHTML = `
        <div class="question-card">
          <div class="q-meta">
            <span>${esc(q.categoryIcon || '🎄')} ${esc(q.category)}</span>
            <span class="q-points-pill">${q.points}</span>
            ${q.type === 'cat' ? '<span style="color:var(--red);">🐱 Кот в мешке</span>' : ''}
          </div>

          <div class="q-text">${esc(q.text)}</div>

          ${
            state.timer
              ? `<div style="width:100%; display:flex; flex-direction:column; align-items:center; gap:6px;">
                  <div class="timer-bar-wrap"><div class="timer-bar-fill" id="timerFill"></div></div>
                  <div id="timerText" style="font-size:14px; color:var(--muted);">${esc(state.timer.label)}</div>
                </div>`
              : ''
          }

          ${bannerHtml}
          ${answerHtml}
          <div class="q-actions">${actionsHtml}</div>
          ${manualBuzzHtml}
        </div>
      `;

      const btnReveal = document.getElementById('btnReveal');
      if (btnReveal) btnReveal.onclick = () => send({ type: 'reveal_answer' });

      const btnCorrect = document.getElementById('btnCorrect');
      if (btnCorrect) btnCorrect.onclick = () => send({ type: 'judge_answer', correct: true });

      const btnWrong = document.getElementById('btnWrong');
      if (btnWrong) btnWrong.onclick = () => send({ type: 'judge_answer', correct: false });

      const btnNextQ = document.getElementById('btnNextQ');
      if (btnNextQ) btnNextQ.onclick = () => send({ type: 'next_from_question' });

      stage.querySelectorAll('[data-mbuzz]').forEach(btn => {
        btn.onclick = () => send({ type: 'manual_buzz', teamId: btn.dataset.mbuzz });
      });
      return;
    }

    if (state.phase === 'final_wager') {
      const boxes = state.teams
        .map(t => {
          const done = t.finalWager !== null && t.finalWager !== undefined;
          return `
            <div class="final-team-box ${done ? 'judged-ok' : ''}">
              <div style="font-size:22px; font-weight:800;">${esc(t.avatar)} ${esc(t.name)}</div>
              <div style="font-size:15px; color:var(--muted);">Счёт: ${t.score}</div>
              <div style="font-size:18px; font-weight:700; color:${done ? 'var(--green)' : 'var(--gold)'};">
                ${done ? '✅ Ставка сделана!' : '⏳ Думают над ставкой…'}
              </div>
            </div>`;
        })
        .join('');

      stage.innerHTML = `
        <div class="question-card">
          <div style="font-size:20px; color:var(--gold); font-weight:800; letter-spacing:2px;">🏆 СУПЕР-ФИНАЛ • ЭТАП 1: СТАВКИ</div>
          <div style="font-size:38px; font-weight:900;">${esc(state.finalQuestion.category)}</div>
          <div style="font-size:19px; color:var(--muted);">Выберите тайную ставку на своих телефонах! (Если баллов мало — можно поставить до 500)</div>
          <div class="final-teams-grid">${boxes}</div>
          <button class="btn btn-gold btn-lg" id="btnOpenFinalQ">🔥 Открыть финальный вопрос!</button>
        </div>
      `;
      document.getElementById('btnOpenFinalQ').onclick = () => send({ type: 'start_final_question' });
      return;
    }

    if (state.phase === 'final_question') {
      const boxes = state.teams
        .map(t => {
          const done = t.finalAnswer !== null && t.finalAnswer !== undefined;
          return `
            <div class="final-team-box ${done ? 'judged-ok' : ''}">
              <div style="font-size:20px; font-weight:800;">${esc(t.avatar)} ${esc(t.name)}</div>
              <div style="font-size:16px; color:${done ? 'var(--green)' : 'var(--gold)'};">
                ${done ? '✅ Ответ отправлен!' : '✍️ Пишут ответ…'}
              </div>
            </div>`;
        })
        .join('');

      stage.innerHTML = `
        <div class="question-card">
          <div style="font-size:18px; color:var(--gold); font-weight:800;">🏆 СУПЕР-ФИНАЛ • ${esc(state.finalQuestion.category)}</div>
          <div class="q-text" style="font-size:clamp(22px, 2.6vw, 34px);">${esc(state.finalQuestion.text)}</div>
          <div style="width:100%; display:flex; flex-direction:column; align-items:center; gap:6px;">
            <div class="timer-bar-wrap"><div class="timer-bar-fill" id="timerFill"></div></div>
            <div id="timerText" style="font-size:14px; color:var(--muted);">Время на размышление</div>
          </div>
          <div class="final-teams-grid">${boxes}</div>
          <button class="btn btn-gold btn-lg" id="btnRevealFinal">👁️ Раскрыть ответы!</button>
        </div>
      `;
      document.getElementById('btnRevealFinal').onclick = () => send({ type: 'start_final_reveal' });
      return;
    }

    if (state.phase === 'final_reveal') {
      const boxes = state.teams
        .map(t => {
          const cls = t.finalJudged ? (t.finalCorrect ? 'judged-ok' : 'judged-bad') : '';
          return `
            <div class="final-team-box ${cls}">
              <div style="font-size:22px; font-weight:800;">${esc(t.avatar)} ${esc(t.name)}</div>
              <div style="font-size:16px; color:var(--gold);">Ставка: <b>${t.finalWager || 0}</b></div>
              <div style="font-size:20px; background:rgba(0,0,0,0.3); padding:10px; border-radius:10px;">
                «${esc(t.finalAnswer || '—')}»
              </div>
              ${
                !t.finalJudged
                  ? `<div style="display:flex; gap:8px; justify-content:center;">
                      <button class="btn btn-green" data-fok="${esc(t.id)}">✅ Верно</button>
                      <button class="btn btn-red" data-fbad="${esc(t.id)}">❌ Мимо</button>
                    </div>`
                  : `<div style="font-weight:800; color:${t.finalCorrect ? 'var(--green)' : 'var(--red)'};">
                      ${t.finalCorrect ? `+${t.finalWager || 0}` : `−${t.finalWager || 0}`}
                    </div>`
              }
            </div>`;
        })
        .join('');

      stage.innerHTML = `
        <div class="question-card">
          <div class="answer-box">
            <div class="ans-label">Правильный ответ финала</div>
            <div class="ans-main">${esc(state.finalQuestion.answer)}</div>
            <div class="ans-note">${esc(state.finalQuestion.note)}</div>
          </div>
          <div class="final-teams-grid">${boxes}</div>
          <button class="btn btn-gold btn-lg" id="btnFinishGame">🎆 Подвести итоги и запустить салют!</button>
        </div>
      `;

      stage.querySelectorAll('[data-fok]').forEach(b => {
        b.onclick = () => send({ type: 'judge_final_team', teamId: b.dataset.fok, correct: true });
      });
      stage.querySelectorAll('[data-fbad]').forEach(b => {
        b.onclick = () => send({ type: 'judge_final_team', teamId: b.dataset.fbad, correct: false });
      });
      document.getElementById('btnFinishGame').onclick = () => send({ type: 'finish_game' });
      return;
    }

    if (state.phase === 'gameover') {
      const sorted = [...state.teams].sort((a, b) => b.score - a.score);
      const order = [];
      if (sorted[1]) order.push({ team: sorted[1], place: 2, medal: '🥈', cls: 'podium-2' });
      if (sorted[0]) order.push({ team: sorted[0], place: 1, medal: '🥇', cls: 'podium-1' });
      if (sorted[2]) order.push({ team: sorted[2], place: 3, medal: '🥉', cls: 'podium-3' });

      const podiumHtml = order
        .map(
          item => `
          <div class="podium-col ${item.cls}">
            <div style="font-size:44px;">${item.medal}</div>
            <div style="font-size:42px;">${esc(item.team.avatar)}</div>
            <div style="font-size:24px; font-weight:900;">${esc(item.team.name)}</div>
            <div style="font-size:32px; font-weight:900; color:var(--gold-bright);">${item.team.score}</div>
          </div>`
        )
        .join('');

      stage.innerHTML = `
        <div class="question-card" style="background:rgba(12, 26, 62, 0.88);">
          <div style="font-size:42px; font-weight:900; color:var(--gold-bright);">🎆 С НОВЫМ 2027 ГОДОМ! 🎆</div>
          <div class="podium">${podiumHtml}</div>
          <button class="btn btn-gold btn-lg" id="btnResetGame">🔄 Сыграть ещё раз</button>
        </div>
      `;
      document.getElementById('btnResetGame').onclick = () => send({ type: 'reset_game' });
    }
  }

  function renderScoreboard() {
    const sb = document.getElementById('scoreboard');
    if (!state.teams.length) {
      sb.innerHTML = '';
      return;
    }

    const maxScore = Math.max(...state.teams.map(t => t.score));
    const leadersCount = state.teams.filter(t => t.score === maxScore).length;

    sb.innerHTML = state.teams
      .map(t => {
        const isLeader = maxScore > 0 && t.score === maxScore && leadersCount === 1;
        const isTurn = state.phase === 'board' && state.activeTeamId === t.id;
        const isBuzzed = state.phase === 'question' && state.buzz.buzzedTeamId === t.id;
        return `
          <div class="team-pill ${isTurn ? 'active-turn' : ''} ${isBuzzed ? 'buzzed' : ''}" data-turn="${esc(t.id)}">
            ${isLeader ? '<div class="crown">👑</div>' : ''}
            ${isTurn ? '<div class="turn-tag">ХОД</div>' : ''}
            <div class="t-avatar">${esc(t.avatar)}</div>
            <div class="t-info">
              <div class="t-name">${esc(t.name)}</div>
              <div class="t-sub">
                <span class="dot ${t.connected ? 'on' : 'off'}"></span>
                <span>${t.connected ? 'онлайн' : 'с ПК'}</span>
              </div>
            </div>
            <div class="t-score ${t.score < 0 ? 'neg' : ''}">${t.score}</div>
            <div class="score-tweaks">
              <button class="tweak-btn" data-adj="${esc(t.id)}" data-val="100">+100</button>
              <button class="tweak-btn" data-adj="${esc(t.id)}" data-val="-100">−100</button>
            </div>
          </div>`;
      })
      .join('');

    sb.querySelectorAll('[data-adj]').forEach(btn => {
      btn.onclick = e => {
        e.stopPropagation();
        send({ type: 'adjust_score', teamId: btn.dataset.adj, delta: Number(btn.dataset.val) });
      };
    });

    sb.querySelectorAll('[data-turn]').forEach(pill => {
      pill.onclick = () => {
        if (state.phase === 'board') {
          send({ type: 'set_active_team', teamId: pill.dataset.turn });
        }
      };
    });
  }
})();
