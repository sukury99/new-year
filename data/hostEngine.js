// Харизматичный ИИ-ведущий «Дед Мороз 2.0»
// Генерирует живые, смешные и добрые подколки с подстановкой названий команд и очков!

const recentMemory = new Map();

function pick(key, variants) {
  const lastIdx = recentMemory.get(key);
  let idx = Math.floor(Math.random() * variants.length);
  if (variants.length > 1 && idx === lastIdx) {
    idx = (idx + 1) % variants.length;
  }
  recentMemory.set(key, idx);
  return variants[idx];
}

function fmt(template, ctx) {
  return template
    .replace(/\{team\}/g, ctx.teamName || 'Команда')
    .replace(/\{points\}/g, String(ctx.points ?? ''))
    .replace(/\{score\}/g, String(ctx.score ?? ''))
    .replace(/\{streak\}/g, String(ctx.streak ?? ''))
    .replace(/\{category\}/g, ctx.category || '')
    .replace(/\{roundTitle\}/g, ctx.roundTitle || '');
}

function generateHostLine(eventType, ctx = {}) {
  switch (eventType) {
    case 'team_join':
      return {
        mood: 'happy',
        text: fmt(
          pick('team_join', [
            'Опа! Команда «{team}» в здании! Остальным советую пристегнуться!',
            'Приветствуем команду «{team}»! На вид очень опасные соперники!',
            '«{team}» подключились! Телефон заряжен, оливье на тарелке — к бою готовы!',
            'Встречаем команду «{team}»! Посмотрим, кто тут главный эрудит за столом!'
          ]),
          ctx
        )
      };

    case 'game_start':
      return {
        mood: 'excited',
        text: fmt(
          pick('game_start', [
            'Погнали! Новогодняя «Своя Игра» объявляется открытой! Первыми выбирают «{team}»!',
            'Свет, камеры, мандарины! Начинаем битву поколений! Право первого хода у «{team}»!'
          ]),
          ctx
        )
      };

    case 'question_open':
      return {
        mood: 'thinking',
        text: fmt(
          pick('question_open', [
            'Тема «{category}» за {points}! Пальцы на кнопки, телефоны наготове!',
            'Ох, интересный вопросик за {points}! Кто самый быстрый за этим столом?',
            '{points} баллов на кону! Не жмите наугад… хотя нет, жмите, мне же смешнее будет!',
            'Внимание на экран! Вопрос за {points} из категории «{category}»!'
          ]),
          ctx
        )
      };

    case 'buzz':
      return {
        mood: 'surprised',
        text: fmt(
          pick('buzz', [
            'Молниеносная реакция! Кнопку жмёт «{team}»! Слушаем вашу версию!',
            'Ого, «{team}» даже дочитать не дали! Ну давайте, удивите всех на {points} баллов!',
            'Первыми успели «{team}»! Только не говорите сейчас «ой, мы случайно нажали»!',
            '«{team}» берут микрофон! Вся семья затаила дыхание…'
          ]),
          ctx
        )
      };

    case 'correct':
      return {
        mood: 'celebrate',
        text: fmt(
          pick('correct', [
            'Бинго! «{team}» забирают +{points}! Кто там говорил, что перед Новым годом мозг отдыхает?',
            'Красота! +{points} в копилку «{team}»! Аплодисменты за столом!',
            'Точно в цель! «{team}» получают +{points}! Кажется, кто-то тайно гуглил под салатом!',
            'Браво, «{team}»! Уверенно, чётко, красиво — держите +{points} баллов!',
            'Ого-го! «{team}» на опыте забирают +{points}! Соперники, просыпайтесь!'
          ]),
          ctx
        )
      };

    case 'streak':
      return {
        mood: 'fire',
        text: fmt(
          pick('streak', [
            'Остановите их кто-нибудь! У «{team}» уже {streak} верных ответа подряд! +{points}!',
            '«{team}» просто в огне! Серия из {streak} попаданий! Вы случайно не авторы этих вопросов?!',
            'Машина! «{team}» сметают всё на своём пути — уже {streak} подряд и +{points}!'
          ]),
          ctx
        )
      };

    case 'steal_correct':
      return {
        mood: 'cheeky',
        text: fmt(
          pick('steal_correct', [
            'Вот это хищники! «{team}» красиво перехватывают вопрос и уносят +{points} прямо из-под носа!',
            'Мастерский перехват от «{team}»! +{points} баллов — спасибо соперникам за подсказку!',
            'Пока одни ошибались, «{team}» спокойно забрали +{points}! Чистая тактика!'
          ]),
          ctx
        )
      };

    case 'new_leader':
      return {
        mood: 'celebrate',
        text: fmt(
          pick('new_leader', [
            'Смена власти за новогодним столом! «{team}» вырываются на ПЕРВОЕ место ({score} баллов)!',
            'Переворот в таблице! «{team}» теперь лидеры с результатом {score}! Конкуренты, срочно ешьте мандарины для мозга!',
            'Опа-опа! «{team}» забирают корону лидера! Кто осмелится их догнать?'
          ]),
          ctx
        )
      };

    case 'wrong':
      return {
        mood: 'laugh',
        text: fmt(
          pick('wrong', [
            'Охх, ха-ха, как так, команда «{team}» — быть такими уверенными и получить −{points} очков!',
            'Ай-яй-яй, «{team}»! Смелость на 100%, точность на 0%! Минус {points}, остальные — ваш шанс перехватить!',
            'Ха-ха, «{team}», отличная версия… жаль, что вообще не та! −{points} баллов! Кто заберёт?',
            'Упс! «{team}» красиво улетают на −{points}! Зато было очень уверенно!',
            'Ой, «{team}»! Кажется, шампанское или газировка уже начинают действовать — минус {points}!'
          ]),
          ctx
        )
      };

    case 'wrong_streak':
      return {
        mood: 'troll',
        text: fmt(
          pick('wrong_streak', [
            'Команда «{team}», вы сегодня решили копать в минус до самого центра Земли? Ещё −{points}!',
            'Ох, «{team}», снова мимо и −{points}! Может, попробуете нажимать кнопку чуть-чуть попозже? Ха-ха!',
            '«{team}» коллекционируют минусы! Ещё −{points} — зато какая интрига для камбэка!'
          ]),
          ctx
        )
      };

    case 'nobody_answered':
      return {
        mood: 'shrug',
        text: pick('nobody_answered', [
          'Тишина за столом… Ну ладно, зато теперь все будут знать правильный ответ!',
          'Никто не рискнул! А зря, вопрос был вполне берущийся!',
          'Эх, уплыли баллы в сугроб! Идём дальше!'
        ])
      };

    case 'cat_in_bag':
      return {
        mood: 'excited',
        text: fmt(
          pick('cat_in_bag', [
            'МЯУ! Это КОТ В МЕШКЕ за {points}! «{team}», кому из соперников подкинете этот сюрприз?',
            'Опа! КОТ В МЕШКЕ! «{team}» должны отдать этот вопрос другой команде. Выбирайте с хитрой улыбкой!'
          ]),
          ctx
        )
      };

    case 'cat_assigned':
      return {
        mood: 'cheeky',
        text: fmt(
          pick('cat_assigned', [
            'Кота в мешке получает команда «{team}»! Отдувайтесь за {points} баллов — отказаться нельзя!',
            'Подарочек прилетел команде «{team}»! Если ответите верно — красиво отомстите на +{points}!'
          ]),
          ctx
        )
      };

    case 'round_change':
      return {
        mood: 'fire',
        text: fmt(
          pick('round_change', [
            'Переходим дальше: {roundTitle}! Баллы выросли вдвое — сейчас всё может перевернуться!',
            'Встречаем {roundTitle}! Теперь одна ошибка стоит дорого, а один верный ответ делает вас королями стола!'
          ]),
          ctx
        )
      };

    case 'final_start':
      return {
        mood: 'excited',
        text: fmt(
          pick('final_start', [
            'СУПЕР-ФИНАЛ! Тема: «{category}». Делайте тайные ставки с телефонов — можно рискнуть всем!',
            'Решающий момент вечера! Тема финала: «{category}». Кто рискнёт по-крупному?'
          ]),
          ctx
        )
      };

    case 'final_question_open':
      return {
        mood: 'thinking',
        text: 'Ставки сделаны! Внимание на финальный вопрос — у вас 60 секунд, чтобы посовещаться и отправить ответ с телефона!'
      };

    case 'final_reveal':
      return {
        mood: 'surprised',
        text: 'Время вышло! Раскрываем правильный ответ и проверяем, кто стал главным чемпионом этого Нового года!'
      };

    case 'final_team_correct':
      return {
        mood: 'celebrate',
        text: fmt('ДААА! Команда «{team}» отвечает верно и забирает свою ставку +{points}! Итого {score}!', ctx)
      };

    case 'final_team_wrong':
      return {
        mood: 'laugh',
        text: fmt('Ой-ой-ой! У «{team}» ставка не сыграла — сгорает {points} баллов! Вот это драма в финале!', ctx)
      };

    case 'gameover':
      return {
        mood: 'celebrate',
        text: fmt(
          'УРА! Победитель Новогодней Своей Игры — команда «{team}» ({score} баллов)! Поднимаем бокалы за чемпионов и за самую классную семью! С Новым годом!',
          ctx
        )
      };

    case 'random_banter':
    default:
      return {
        mood: 'cheeky',
        text: pick('random_banter', [
          'Напоминаю правило: кто жуёт оливье во время вопроса, отвечает с набитым ртом — так смешнее!',
          'Кто сегодня проиграет, тот завтра моет посуду… шучу, конечно! Или нет? 😈',
          'Интересный факт: мандарин повышает скорость нажатия кнопки на телефоне на 12%. Проверено Дедом Морозом!',
          'Не ссорьтесь внутри команды! Помните: у вас один телефон на двоих, не сломайте экран в пылу азарта!',
          'Кто-нибудь проверял, не замёрз ли там салат? Ладно, играем дальше!'
        ])
      };
  }
}

const GEMINI_EVENTS = new Set([
  'correct',
  'wrong',
  'wrong_streak',
  'streak',
  'steal_correct',
  'new_leader',
  'cat_in_bag',
  'gameover',
  'random_banter'
]);

const EVENT_PROMPTS = {
  correct: ctx => `Команда «${ctx.teamName}» только что ПРАВИЛЬНО ответила на вопрос за ${ctx.points} баллов (их счёт теперь ${ctx.score}). Похвали их с весёлой новогодней подколкой!`,
  wrong: ctx => `Команда «${ctx.teamName}» уверенно нажала кнопку, но ОШИБЛАСЬ и получила −${ctx.points} баллов (их счёт теперь ${ctx.score})! Смешно и по-доброму подколи их, как шоумен за семейным столом (в стиле «охх ха-ха, как так быть такими уверенными и получить минус!»).`,
  wrong_streak: ctx => `Команда «${ctx.teamName}» ошибается уже подряд и снова получает −${ctx.points} (счёт ${ctx.score})! Смешно подколи их про «копание в минус», но по-доброму!`,
  streak: ctx => `Команда «${ctx.teamName}» отвечает верно уже ${ctx.streak} раз подряд (+${ctx.points})! Пошути, что они в ударе или тайно гуглят под оливье!`,
  steal_correct: ctx => `Команда «${ctx.teamName}» красиво ПЕРЕХВАТИЛА вопрос после ошибки соперников и забрала +${ctx.points}! Пошути про хищников за новогодним столом!`,
  new_leader: ctx => `Команда «${ctx.teamName}» только что вырвалась на ПЕРВОЕ МЕСТО с результатом ${ctx.score} баллов! Прокомментируй смену лидера с юмором!`,
  cat_in_bag: ctx => `Выпал «Кот в мешке» за ${ctx.points}! Команда «${ctx.teamName}» должна подкинуть этот вопрос соперникам. Пошути про «новогодний подарочек»!`,
  gameover: ctx => `Игра закончилась! Победила команда «${ctx.teamName}» с результатом ${ctx.score} баллов! Скажи яркое, смешное и тёплое новогоднее поздравление всей семье!`,
  random_banter: () => `Скажи короткую смешную новогоднюю подколку или тост-шутку для семьи за праздничным столом (3 команды: 14, 19 и 40 лет, оливье, мандарины).`
};

async function generateGeminiHostLine(eventType, ctx = {}) {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || !GEMINI_EVENTS.has(eventType)) return null;

  const model = process.env.GEMINI_MODEL || 'gemini-3.5-flash-lite';
  const fallback = generateHostLine(eventType, ctx);

  const scoreboardText = (ctx.teams || [])
    .map(t => `${t.name}: ${t.score}`)
    .join(', ');

  const eventDesc = EVENT_PROMPTS[eventType](ctx);
  const prompt = [
    'Ты — харизматичный, весёлый ИИ-ведущий «Дед Мороз 2.0» на семейной новогодней «Своей Игре».',
    'За столом 3 команды по 2 человека (возраст 14, 19 и 40 лет).',
    scoreboardText ? `Текущий счёт команд: ${scoreboardText}.` : '',
    `Событие: ${eventDesc}`,
    'Правила ответа:',
    '- Ответь ОДНОЙ короткой яркой репликой (1–2 предложения, максимум 190 символов).',
    '- Добрый семейный юмор, без мата и грубости, с живыми эмоциями («Охх, ха-ха», «Ого!», «Ну вы даёте!»).',
    '- Без кавычек вокруг всей фразы, без markdown, просто чистый текст реплики.'
  ]
    .filter(Boolean)
    .join('\n');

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
        generationConfig: {
          temperature: 1.0,
          maxOutputTokens: 120
        }
      })
    });

    if (!res.ok) return null;
    const data = await res.json();
    const rawText = data?.candidates?.[0]?.content?.parts?.[0]?.text;
    if (!rawText) return null;

    const clean = rawText.trim().replace(/^["«]|["»]$/g, '').replace(/\s+/g, ' ');
    if (!clean) return null;

    return {
      mood: fallback.mood,
      text: clean,
      ai: true
    };
  } catch {
    return null;
  } finally {
    clearTimeout(timeout);
  }
}

module.exports = { generateHostLine, generateGeminiHostLine, GEMINI_EVENTS };
