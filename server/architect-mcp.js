import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js'
import { z } from 'zod'
import { pathToFileURL } from 'node:url'

const brief = {
  idea: z.object({
    title: z.string().trim().min(1).max(100),
    text: z.string().trim().min(1).max(1500),
    category: z.string().trim().min(1).max(80).optional(),
  }).strict(),
  skills: z.string().trim().min(1).max(500),
  hoursPerWeek: z.number().finite().min(1).max(168),
  budget: z.number().finite().min(0).max(100000000),
  outcome: z.string().trim().min(1).max(500),
}
export const briefSchema = z.object(brief).strict()
const text = z.string().trim().min(1).max(4000)
const strings = z.array(text).max(30)
export const outputSchemas = {
  analyze_feasibility: z.object({
    complexity: text,
    explanation: text,
    assumptions: strings,
    risks: strings,
    signals: z.object({
      map: z.boolean(), audio: z.boolean(), payments: z.boolean(), ai: z.boolean(),
      mobile: z.boolean(), auth: z.boolean(), realtime: z.boolean(), hardware: z.boolean(),
      beginner: z.boolean(), lowTime: z.boolean(), lowBudget: z.boolean(),
    }).strict(),
  }).strict(),
  suggest_tech_stack: z.object({ stack: z.array(z.object({ part: text, technology: text, reason: text }).strict()).max(20), budgetNote: text }).strict(),
  generate_mvp_plan: z.object({ goal: text, scenario: text, included: strings, excluded: strings, firstAction: text }).strict(),
  break_into_tasks: z.object({
    stages: z.array(z.object({
      name: text,
      priority: z.enum(['Критический', 'Высокий', 'Средний', 'Низкий']),
      tasks: strings,
      checkpoint: text,
      minHours: z.number().finite().nonnegative(),
      maxHours: z.number().finite().nonnegative(),
    }).strict()).max(20),
  }).strict(),
  estimate_effort: z.object({ minHours: z.number().finite().nonnegative(), maxHours: z.number().finite().nonnegative(), minWeeks: z.number().finite().nonnegative(), maxWeeks: z.number().finite().nonnegative(), basis: text }).strict(),
}

function detect(b) {
  const all = `${b.idea.title} ${b.idea.text} ${b.outcome} ${b.idea.category || ''}`.toLowerCase()
  return {
    map: /карт[аыуе]|гео|map|location|маршрут/.test(all),
    audio: /звук|аудио|audio|голос|подкаст/.test(all),
    payments: /оплат|плат[её]ж|payment|подписк|покупк/.test(all),
    ai: /ии|нейросет|искусственн|\bai\b|генерац|рекоменд/.test(all),
    mobile: /мобильн|смартфон|приложени[ея].{0,30}(телефон|мобильн)|ios|android/.test(all),
    auth: /аккаунт|пользовател|регистрац|вход|профил|сообществ/.test(all),
    realtime: /в реальном времени|онлайн|совместн|чат|трансляц/.test(all),
    hardware: /датчик|устройств|arduino|робот|оборудован/.test(all),
    beginner: /начина|изучаю|нович|без опыт|с нуля/i.test(b.skills),
    lowTime: b.hoursPerWeek < 5,
    lowBudget: b.budget < 5000,
    category: b.idea.category || '',
    outcomeText: b.outcome.toLowerCase(),
    domain: /искусств|творч|музык/.test(all) ? 'творческого проекта'
      : /город|район|мест|пространств/.test(all) ? 'городского сервиса'
        : /бизнес|предприним|торговл/.test(all) ? 'бизнес-проекта'
          : /наук|исследован|образован|обучен/.test(all) ? 'образовательного или исследовательского проекта'
            : /путешеств|туризм|маршрут/.test(all) ? 'сервиса для путешествий'
              : b.idea.category ? `проекта категории «${b.idea.category}»` : 'проекта',
  }
}

function selectedFeatureKeys(d) {
  const keys = ['map', 'audio', 'payments', 'ai', 'mobile']
  if (d.auth || d.realtime) keys.push('collaboration')
  if (d.hardware) keys.push('hardware')
  const detected = keys.filter((key) => key === 'collaboration'
    ? d.auth || d.realtime
    : d[key])
  const outcomeTerms = {
    map: /карт|гео|map|location|маршрут/,
    audio: /звук|аудио|audio|голос|подкаст/,
    payments: /оплат|плат[её]ж|payment|подписк|покупк/,
    ai: /ии|нейросет|искусственн|\bai\b|генерац|рекоменд/,
    mobile: /мобильн|смартфон|приложени[ея]|ios|android/,
    collaboration: /аккаунт|пользовател|регистрац|вход|профил|сообществ|реальном времени|совместн|чат|трансляц/,
    hardware: /датчик|устройств|arduino|робот|оборудован/,
  }
  const outcomeRelevant = detected.filter((key) => outcomeTerms[key].test(d.outcomeText))
  const ordered = [...outcomeRelevant, ...detected.filter((key) => !outcomeRelevant.includes(key))]
  return ordered.slice(0, d.lowTime || d.lowBudget ? 1 : 2)
}

function buildStages(b, d) {
  const stages = [{
    name: 'Проверка основной гипотезы',
    priority: 'Критический',
    tasks: [`Записать, кто проходит сценарий и какой наблюдаемый результат «${b.outcome}» считается успехом.`, 'Проверить сценарий на одном потенциальном пользователе или вручную.'],
    checkpoint: 'Есть короткая формулировка пользователя, действия и измеримого признака успеха; проведена хотя бы одна проверка сценария.',
    minHours: 2,
    maxHours: 4,
  }]

  if (d.beginner) {
    stages.push({
      name: 'Подготовка и обучение',
      priority: 'Высокий',
      tasks: ['Выбрать один вводный материал по выбранному стеку и повторить только нужный для MVP пример.', 'Зафиксировать незнакомые термины и решить один блокирующий вопрос до разработки.'],
      checkpoint: 'Учебный пример запускается локально, а выбранный инструмент умеет выполнить действие, нужное для основного сценария.',
      minHours: 3,
      maxHours: 6,
    })
  }

  stages.push({
    name: 'Прототип основного сценария',
    priority: 'Высокий',
    tasks: [`Собрать минимальный путь к результату «${b.outcome}» для идеи «${b.idea.title}».`, 'Использовать тестовые или введённые вручную данные; пока не добавлять автоматизацию и внешние интеграции.'],
    checkpoint: 'Основной сценарий можно пройти от начала до результата на тестовых данных без ручного исправления кода.',
    minHours: 6,
    maxHours: 12,
  })

  const categoryWork = {
    'Технологии': ['Проверить один технический риск отдельным небольшим экспериментом', 'Зафиксировать простой способ повторить эксперимент'],
    'Искусство': ['Показать один образец материала и проверить его подачу', 'Уточнить права на используемые материалы'],
    'Город': ['Проверить сценарий на одном месте или районе', 'Уточнить, кто обновляет данные о местах'],
    'Наука': ['Подготовить небольшой тестовый набор наблюдений', 'Уточнить, как пользователь интерпретирует результат'],
    'Бизнес': ['Проверить процесс вручную на одном типовом заказе или услуге', 'Прикинуть затраты на один реальный сценарий'],
    'Путешествия': ['Проверить один маршрут или точку назначения на тестовых данных', 'Уточнить источник и актуальность сведений'],
    'Быт': ['Проверить ежедневный сценарий на одном конкретном примере', 'Уточнить, что пользователь вводит сам, а что получает автоматически'],
  }
  const domainTasks = categoryWork[d.category]
  if (domainTasks) stages.push({
    name: `Проверка категории «${d.category}»`,
    priority: 'Средний',
    tasks: domainTasks,
    checkpoint: 'Подготовлен один проверяемый пример из указанной категории, а источник данных или ограничение описаны.',
    minHours: 2,
    maxHours: 5,
  })

  const featureStages = []
  if (d.map) featureStages.push({
    key: 'map',
    name: 'Проверка карты и данных',
    tasks: ['Начать со списка точек или одного тестового района; использовать локальные/тестовые данные.', 'Проверить, помогает ли карта пройти основной сценарий.'],
    checkpoint: 'На тестовом наборе отображается одна точка или маршрут, и пользователь понимает, что делать дальше.',
    minHours: 3, maxHours: 6,
  })
  if (d.audio) featureStages.push({
    key: 'audio',
    name: 'Проверка аудио-сценария',
    tasks: ['Подготовить один короткий тестовый аудиофайл и подпись к нему.', 'Проверить воспроизведение и текстовую альтернативу.'],
    checkpoint: 'Один тестовый файл воспроизводится на целевом устройстве, а его содержание понятно без дополнительной интеграции.',
    minHours: 2, maxHours: 4,
  })
  if (d.payments) featureStages.push({
    key: 'payments',
    name: 'Проверка платёжной гипотезы',
    tasks: ['Показать тестовый экран или макет без ввода платёжных данных.', 'Проверить интерес к предложению разговором или ручной заявкой.'],
    checkpoint: 'Есть зафиксированный ответ целевого пользователя на предложение; реальные списания и платёжный провайдер не используются.',
    minHours: 2, maxHours: 4,
  })
  if (d.ai) featureStages.push({
    key: 'ai',
    name: 'Проверка ИИ-сценария',
    tasks: ['Сравнить ожидаемый результат на трёх заранее записанных примерах вручную или локальной заглушкой.', 'Записать критерии проверки результата и вариант работы без ИИ.'],
    checkpoint: 'Для трёх тестовых примеров записаны ожидаемый результат и ручная оценка; внешняя модель/API не требуется.',
    minHours: 3, maxHours: 5,
  })
  if (d.mobile) featureStages.push({
    key: 'mobile',
    name: 'Проверка мобильного сценария',
    tasks: ['Открыть основной экран на узком viewport или реальном телефоне.', 'Проверить ввод, прокрутку и доступность основного действия.'],
    checkpoint: 'Основное действие выполняется на узком экране без горизонтальной прокрутки и перекрытых элементов.',
    minHours: 2, maxHours: 4,
  })
  if (d.auth || d.realtime) featureStages.push({
    key: 'collaboration',
    name: 'Проверка совместного сценария',
    tasks: ['Смоделировать обмен между двумя пользователями вручную или последовательными обновлениями.', 'Отложить чат, push и синхронизацию в реальном времени.'],
    checkpoint: 'Два тестовых пользователя завершают основной обмен последовательно; realtime-инфраструктура не подключалась.',
    minHours: 3, maxHours: 5,
  })
  if (d.hardware) featureStages.push({
    key: 'hardware',
    name: 'Проверка сценария устройства',
    tasks: ['Сначала подать имитированные показания или один вручную записанный пример.', 'Записать, какое поведение устройства нужно подтвердить отдельно.'],
    checkpoint: 'Прототип обрабатывает один пример входных данных, а необходимость реального устройства подтверждена отдельно.',
    minHours: 3, maxHours: 6,
  })

  // Under tight time or budget, validate only the single most relevant feature;
  // remaining feature work stays visible as explicitly deferred scope.
  const selected = selectedFeatureKeys(d)
  const order = new Map(selected.map((key, index) => [key, index]))
  stages.push(...featureStages.filter((stage) => order.has(stage.key))
    .sort((left, right) => order.get(left.key) - order.get(right.key))
    .map(({ key, ...stage }) => ({
    ...stage,
    priority: 'Средний',
  })))

  stages.push({
    name: 'Проверка результата и следующий шаг',
    priority: 'Высокий',
    tasks: ['Показать прототип 2–3 потенциальным пользователям или пройти тестовый сценарий самостоятельно.', 'Записать наблюдения и выбрать одно изменение для следующей итерации.'],
    checkpoint: 'Есть заметки по 2–3 проверкам либо явно отмечено, что проверка пока не проводилась; выбран один следующий шаг.',
    minHours: 3,
    maxHours: 6,
  })
  return stages
}

const tools = {
  analyze_feasibility: {
    description: 'Оценить сложность и риски по теме, категории, ресурсам и нужным функциям.',
    run(b) {
      const d = detect(b), features = ['map', 'audio', 'payments', 'ai', 'mobile', 'auth', 'realtime', 'hardware'].filter((key) => d[key]).length
      const featureLabels = [
        ['map', 'карта или геоданные'], ['audio', 'аудио'], ['payments', 'платежи'],
        ['ai', 'ИИ-функция'], ['mobile', 'мобильный сценарий'], ['auth', 'аккаунты'],
        ['realtime', 'совместная работа'], ['hardware', 'устройство или датчик'],
      ].filter(([key]) => d[key]).map(([, label]) => label)
      const constraints = []
      if (d.beginner) constraints.push('нужно предусмотреть обучение')
      if (d.lowTime) constraints.push('менее 5 часов в неделю: меньше параллельных задач и длиннее календарный срок')
      if (d.lowBudget) constraints.push('бюджет менее 5 000 ₽: начать с ручного/локального теста и отложить платные интеграции')
      const complexity = features >= 4 ? 'высокая' : features >= 2 ? 'средняя или высокая' : features ? 'средняя' : 'начальная'
      const risks = ['Целевой пользователь и критерий успеха пока описаны кратко: проверьте сценарий до расширения MVP.']
      if (d.map) risks.push('Карты и геоданные: проверьте лицензию, точность и стоимость источника.')
      if (d.audio) risks.push('Аудиофайлы: проверьте права, хранение и мобильную загрузку.')
      if (d.payments) risks.push('Платежи: сначала проверьте спрос без списания денег; провайдер и правила зависят от страны.')
      if (d.ai) risks.push('ИИ: сначала измерьте качество на тестовых примерах; внешняя модель/API в первом срезе не предполагается.')
      if (d.realtime) risks.push('Совместная работа в реальном времени усложняет синхронизацию; начните с одного сценария.')
      if (d.hardware) risks.push('Устройства и датчики зависят от наличия оборудования; используйте имитацию данных для первого прототипа.')
      if (b.hoursPerWeek < 5) risks.push('При менее чем пяти часах в неделю планируйте короткие независимые задачи и увеличьте календарный срок.')
      if (d.lowBudget) risks.push('Ограниченный бюджет влияет на размер первого среза, а не снижает часы, нужные для каждого выбранного этапа.')
      return {
        complexity,
        explanation: `Предварительная сложность ${complexity}. Обнаруженные признаки: ${featureLabels.join(', ') || 'специальные функции не обнаружены'}. Ограничения brief: ${constraints.join('; ') || 'явных ограничений по навыкам, времени и бюджету не обнаружено'}. Учтены категория «${d.category || 'не указана'}» и доступные ${b.hoursPerWeek} ч/неделю.`,
        assumptions: [`MVP проверяет результат «${b.outcome}» на одном основном сценарии ${d.domain}.`, `Бюджет ${b.budget} ₽ определяет допустимый срез и расходы; стоимость сервисов нужно проверить до выбора, а не считать заранее.`, d.beginner ? 'В задачах явно заложены первые шаги обучения и повторение нужного примера.' : 'Объём работ предполагает самостоятельное выполнение одним разработчиком.'],
        risks,
        signals: {
          map: d.map, audio: d.audio, payments: d.payments, ai: d.ai,
          mobile: d.mobile, auth: d.auth, realtime: d.realtime, hardware: d.hardware,
          beginner: d.beginner, lowTime: d.lowTime, lowBudget: d.lowBudget,
        },
      }
    },
  },
  suggest_tech_stack: {
    description: 'Выбрать простой стек под навыки, категорию, функциональные признаки, бюджет и расписание.',
    run(b) {
      const d = detect(b), python = /python|питон/i.test(b.skills), js = /javascript|typescript|react|js|реакт/i.test(b.skills)
      const mobileSkill = /kotlin|swift|flutter|react native/i.test(b.skills)
      const stack = [
        { part: 'Интерфейс', technology: mobileSkill && d.mobile ? 'Имеющийся навык мобильной разработки и один экран' : js ? 'React + Vite' : 'HTML, CSS и JavaScript', reason: js ? 'Совпадает с указанными навыками и сокращает переключение инструментов.' : 'Низкий порог запуска для одного браузерного сценария.' },
        { part: 'Сервер', technology: d.lowBudget ? 'Сначала локальный прототип и ручная обработка без отдельного сервера' : python && !js ? 'Python + Flask' : 'Node.js + Express', reason: d.lowBudget ? 'Сохраняет расходы до проверки спроса; сервер добавляется только если сценарий подтверждён.' : python && !js ? 'Использует указанный Python; API пока можно ограничить одним endpoint.' : 'Подходит для небольшого API, а JavaScript можно переиспользовать на сервере.' },
        { part: 'Данные', technology: 'SQLite', reason: 'Локальная база без отдельного сервера; подходит для проверки прототипа.' },
      ]
      const domainStack = {
        'Технологии': ['Один небольшой технический эксперимент до выбора инфраструктуры', 'Проверяет главный технический риск до расширения стека.'],
        'Искусство': ['Простой каталог карточек и локальные тестовые медиа', 'Сначала проверьте, как воспринимаются материалы, не строя сложную медиаплатформу.'],
        'Город': ['Таблица мест с ручным вводом; карта только при необходимости', 'Позволяет проверить полезность местных данных до автоматизации.'],
        'Наука': ['CSV или SQLite для тестовых наблюдений', 'Сохраняет данные проверяемыми и не требует отдельной инфраструктуры.'],
        'Бизнес': ['Форма заявки и ручная обработка первого сценария', 'Проверяет реальный процесс до разработки биллинга или CRM.'],
        'Путешествия': ['Список точек и простой маршрут; карту добавлять по сигналу пользователей', 'Снижает зависимость от платных карт и больших наборов данных.'],
        'Быт': ['Чек-лист или форма с локальными данными', 'Проверяет привычку и ежедневную пользу на минимальном интерфейсе.'],
      }
      if (domainStack[d.category]) stack.push({ part: `Основа категории «${d.category}»`, technology: domainStack[d.category][0], reason: domainStack[d.category][1] })
      if (d.map) stack.push({ part: 'Карта', technology: 'Список тестовых координат или локальная карта одного района', reason: 'Проверяет пользу геосценария без предположения о платном источнике данных.' })
      if (d.audio) stack.push({ part: 'Аудио', technology: 'HTML audio и короткие тестовые файлы', reason: 'Позволяет проверить сценарий без сложной потоковой инфраструктуры.' })
      if (d.payments) stack.push({ part: 'Платежи', technology: 'Ручная проверка спроса; интеграцию отложить', reason: 'Реальные платежи добавляют юридические и операционные требования.' })
      if (d.ai) stack.push({ part: 'ИИ', technology: 'Локальная заглушка или ручной пример; внешний API отложить', reason: 'Позволяет проверить потребность и критерии качества без платной модели.' })
      if (d.mobile) stack.push({ part: 'Мобильный интерфейс', technology: mobileSkill ? 'Проверить один экран в знакомом мобильном стеке' : 'Адаптивная веб-страница прежде отдельного приложения', reason: 'Проверяет спрос без поддержки двух полноценных платформ.' })
      if (d.realtime) stack.push({ part: 'Совместная работа', technology: 'Последовательное обновление вручную; realtime отложить', reason: 'Проверяет сценарий без сервиса синхронизации, постоянных соединений или фоновых уведомлений.' })
      if (d.hardware) stack.push({ part: 'Устройство', technology: 'Имитация данных перед подключением оборудования', reason: 'Снижает стоимость эксперимента до подтверждения сценария.' })
      return { stack, budgetNote: `Бюджет ${b.budget} ₽ задаёт границы выбранного MVP-среза, но не уменьшает оценку часов на включённые этапы. До публикации отдельно проверьте хостинг, лицензии и возможные тарифы.` }
    },
  },
  generate_mvp_plan: {
    description: 'Сформировать MVP для целевого результата с ограничениями по бюджету, времени и признакам идеи.',
    run(b) {
      const d = detect(b), selected = new Set(selectedFeatureKeys(d))
      const featureDescriptions = {
        map: 'проверка одной тестовой области или списка точек',
        audio: 'проверка одного короткого аудиофайла',
        payments: 'ручная проверка спроса без списания денег',
        ai: 'проверка трёх примеров вручную или локальной заглушкой',
        mobile: 'проверка основного действия на узком экране',
        collaboration: 'последовательная ручная проверка обмена между пользователями',
        hardware: 'проверка на имитированных данных',
      }
      const featureKeys = ['map', 'audio', 'payments', 'ai', 'mobile', 'collaboration', 'hardware']
      const included = [
        'Обязательный минимум: один основной сценарий от начала до заданного результата.',
        'Обязательный минимум: тестовые/локальные данные и проверка с потенциальными пользователями.',
      ]
      for (const key of selected) included.push(`Проверяемый срез: ${featureDescriptions[key]}.`)
      const excluded = ['Отложить: масштабирование, автоматизацию и покупку инфраструктуры до подтверждения спроса.']
      for (const key of featureKeys) {
        const detected = key === 'collaboration' ? d.auth || d.realtime : d[key]
        if (!detected) continue
        if (!selected.has(key)) excluded.push(`Отложить: ${featureDescriptions[key]} — сначала завершить основной сценарий.`)
        if (key === 'payments') excluded.push('Отложить: платёжный провайдер, реальные списания и хранение платёжных данных.')
        if (key === 'ai') excluded.push('Отложить: подключение внешней модели/API; начать с ручной проверки или локальной заглушки.')
        if (key === 'collaboration') excluded.push('Отложить: чат, push и синхронизацию в реальном времени.')
      }
      const firstAction = `За 30 минут запишите один пример: кто использует «${b.idea.title}», что делает и как поймёт, что получил результат «${b.outcome}».`
      return {
        goal: `Проверить, может ли ${d.domain} дать результат: ${b.outcome}`,
        scenario: `Пользователь открывает прототип «${b.idea.title}»${d.category ? ` из категории «${d.category}»` : ''} и проходит один основной сценарий: ${b.outcome}.`,
        included, excluded, firstAction,
      }
    },
  },
  break_into_tasks: {
    description: 'Разбить персонализированный MVP на этапы и оценить часы.',
    run(b) { return { stages: buildStages(b, detect(b)) } },
  },
  estimate_effort: {
    description: 'Суммировать диапазоны этапов и пересчитать их в недели по доступным часам.',
    run(b) {
      const stages = buildStages(b, detect(b)), minHours = stages.reduce((n, s) => n + s.minHours, 0), maxHours = stages.reduce((n, s) => n + s.maxHours, 0)
      return { minHours, maxHours, minWeeks: +(minHours / b.hoursPerWeek).toFixed(1), maxWeeks: +(maxHours / b.hoursPerWeek).toFixed(1), basis: `Часы — сумма работ по выбранному срезу без коэффициента бюджета или доступного расписания; недели рассчитаны делением на ${b.hoursPerWeek} ч/неделю. Время ожидания согласований в часах не учтено.` }
    },
  },
}

export function createArchitectServer() {
  const server = new McpServer({ name: 'museum-project-architect', version: '1.0.0' })
  for (const [name, tool] of Object.entries(tools)) server.tool(name, tool.description, brief, async (args) => {
    const data = outputSchemas[name].parse(tool.run(briefSchema.parse(args)))
    return { content: [{ type: 'text', text: JSON.stringify(data) }] }
  })
  return server
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) await createArchitectServer().connect(new StdioServerTransport())
