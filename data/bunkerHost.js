// ИИ-ведущий «Комендант Бункера» (Gemini API + богатый офлайн-движок подколок)

const recentBunkerMem = new Map();

function pick(key, arr) {
  const last = recentBunkerMem.get(key);
  let idx = Math.floor(Math.random() * arr.length);
  if (arr.length > 1 && idx === last) idx = (idx + 1) % arr.length;
  recentBunkerMem.set(key, idx);
  return arr[idx];
}

function fmt(tpl, ctx) {
  return tpl
    .replace(/\{player\}/g, ctx.playerName || 'Игрок')
    .replace(/\{target\}/g, ctx.targetName || 'Игрок')
    .replace(/\{trait\}/g, ctx.traitLabel || '')
    .replace(/\{value\}/g, ctx.traitValue || '')
    .replace(/\{card\}/g, ctx.cardTitle || '')
    .replace(/\{slots\}/g, String(ctx.slots ?? ''))
    .replace(/\{round\}/g, String(ctx.round ?? ''));
}

function generateBunkerHostFallback(eventType, ctx = {}) {
  switch (eventType) {
    case 'player_join':
      return {
        mood: 'happy',
        text: fmt(
          pick('bj', [
            'К дверям бункера подошёл {player}! Выглядит подозрительно полезным… или это только на первый взгляд?',
            'Приветствуем выжившего: {player}! Посмотрим, пустит ли тебя семья внутрь!',
            '{player} уже на пороге бункера! Держи свои секреты при себе, пока не начнётся допрос!'
          ]),
          ctx
        )
      };

    case 'game_start':
      return {
        mood: 'excited',
        text: fmt(
          'ТРЕВОГА! Катастрофа началась! Мест в бункере всего {slots}, а вас больше! Раскрывайте по 1 характеристике с телефонов и доказывайте, почему именно вы нужны человечеству!',
          ctx
        )
      };

    case 'reveal_trait':
      return {
        mood: 'cheeky',
        text: fmt(
          pick('br', [
            'Опа! {player} раскрывает {trait}: «{value}»! Хм… ну и зачем нам это в бункере? Убеждай семью!',
            'Вот это поворот! У {player} в графе {trait} — «{value}»! Остальные, мотайте на ус!',
            'Ха-ха! {player} признаётся — {trait}: «{value}»! Зал замер, это заявка на победу или билет на мороз?',
            'Интересненько! {player} открывает {trait}: «{value}». Посмотрим, как ты будешь оправдываться!'
          ]),
          ctx
        )
      };

    case 'special_used':
      return {
        mood: 'surprised',
        text: fmt(
          pick('bs', [
            'ВОТ ЭТО ИНТРИГА! {player} разыгрывает спецкарту «{card}»! Правила игры только что перевернулись!',
            'Ой-ой-ой! {player} достаёт козырь из рукава — «{card}»! Кто-то сейчас сильно пожалеет!'
          ]),
          ctx
        )
      };

    case 'vote_start':
      return {
        mood: 'troll',
        text: fmt(
          'Раунд {round}: время сурового выбора! Берите телефоны и ТАЙНО голосуйте, кто сегодня останется за дверью бункера в обнимку со снеговиками!',
          ctx
        )
      };

    case 'vote_tie':
      return {
        mood: 'laugh',
        text: 'Опа, НИЧЬЯ! Семья не смогла договориться — голоса разделились! Даю ещё 15 секунд на дебаты и переголосовываем!'
      };

    case 'player_exiled':
      return {
        mood: 'laugh',
        text: fmt(
          pick('be', [
            'Прощай, {player}! Большинство решило, что на морозе тебе будет свежее! Забирай мандарин на дорожку!',
            'Дверь бункера закрывается перед носом {player}! Охх, ха-ха, какая семейная драма!',
            'Изгнан: {player}! Не переживай, снаружи хотя бы никто не храпит и есть Wi-Fi… ну, почти!'
          ]),
          ctx
        )
      };

    case 'gameover':
      return {
        mood: 'celebrate',
        text: fmt(
          'ДВЕРИ БУНКЕРА ЗАКРЫТЫ! Внутри остались лучшие из лучших: {player}! С таким набором профессий и багажа год под землёй точно будет весёлым! С Новым 2027 годом!',
          ctx
        )
      };

    case 'banter':
    default:
      return {
        mood: 'cheeky',
        text: pick('bb', [
          'Напоминаю: в бункере нет доставки роллов! Думайте, кто вас будет кормить!',
          'Кто громче всех кричит «выгоняйте его!», обычно сам скрывает клаустрофобию, ха-ха!',
          'Выбирайте с умом: вам с этими людьми сидеть в одной комнате целый год без тиктока!',
          'Ох, чувствую, после этой игры кто-то точно будет мыть посуду 1 января!'
        ])
      };
  }
}

const GEMINI_BUNKER_EVENTS = new Set([
  'game_start',
  'reveal_trait',
  'special_used',
  'player_exiled',
  'gameover',
  'banter'
]);

async function generateBunkerGeminiLine(eventType, ctx = {}) {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || !GEMINI_BUNKER_EVENTS.has(eventType)) return null;

  const model = process.env.GEMINI_MODEL || 'gemini-3.5-flash-lite';
  const fallback = generateBunkerHostFallback(eventType, ctx);

  let eventDesc = '';
  if (eventType === 'game_start') {
    eventDesc = `Началась игра «Бункер»! Катастрофа: ${ctx.catastrophe}. Бункер: ${ctx.bunker}. Мест всего ${ctx.slots}. Объяви старт ярко и смешно!`;
  } else if (eventType === 'reveal_trait') {
    eventDesc = `Игрок ${ctx.playerName} только что раскрыл свою карту — ${ctx.traitLabel}: «${ctx.traitValue}». Катастрофа: ${ctx.catastrophe}. Смешно и по-доброму прокомментируй, поможет это выжить в бункере или это провал!`;
  } else if (eventType === 'special_used') {
    eventDesc = `Игрок ${ctx.playerName} применил спецкарту «${ctx.cardTitle}» (${ctx.detail || ''})! Отреагируй как азартный шоумен!`;
  } else if (eventType === 'player_exiled') {
    eventDesc = `Семья проголосовала и ВЫГНАЛА из бункера игрока ${ctx.playerName} (его известные карты: ${ctx.knownTraits || 'тайна'}). Скажи смешную добрую прощальную подколку!`;
  } else if (eventType === 'gameover') {
    eventDesc = `Игра закончена! В бункере остались выжившие: ${ctx.survivorsSummary}. Катастрофа: ${ctx.catastrophe}. Вынеси смешной и тёплый финальный вердикт (2–3 предложения): выжили ли они за этот год и какая смешная история с ними случилась!`;
  } else {
    eventDesc = `Скажи 1 короткую смешную реплику-подколку для семьи за новогодним столом, которая спорит, кого пустить в бункер.`;
  }

  const prompt = [
    'Ты — харизматичный, остроумный ИИ-ведущий «Комендант Бункера» на семейной новогодней игре «Бункер».',
    'Играют 6 членов семьи (14, 19 и 40 лет), атмосфера весёлая и добрая.',
    `Событие: ${eventDesc}`,
    'Правила:',
    eventType === 'gameover'
      ? '- Ответь ярко, 2–3 предложения (до 320 символов).'
      : '- Ответь ОДНОЙ короткой яркой репликой (1–2 предложения, до 200 символов).',
    '- Добрый семейный юмор, без мата и жестокости, без markdown и кавычек вокруг всей фразы.'
  ].join('\n');

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 3800);

  try {
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`;
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal: controller.signal,
      body: JSON.stringify({
        contents: [{ parts: [{ text: prompt }] }],
        generationConfig: { temperature: 1.0, maxOutputTokens: 160 }
      })
    });
    if (!res.ok) return null;
    const data = await res.json();
    const raw = data?.candidates?.[0]?.content?.parts?.[0]?.text;
    if (!raw) return null;
    const clean = raw.trim().replace(/^["«]|["»]$/g, '').replace(/\s+/g, ' ');
    return clean ? { mood: fallback.mood, text: clean, ai: true } : null;
  } catch {
    return null;
  } finally {
    clearTimeout(timeout);
  }
}

module.exports = {
  generateBunkerHostFallback,
  generateBunkerGeminiLine,
  GEMINI_BUNKER_EVENTS
};
