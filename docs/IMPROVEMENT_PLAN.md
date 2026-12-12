# План улучшений IELTS Writing & Speaking Lab

Документ подготовлен по итогам аудита кодовой базы (**Этап 1 из 10**, без изменений кода приложения).

Легенда этапов:
- **Этап 2** — роли и сервер
- **Этап 3** — деньги, подписки и промокоды
- **Этап 4** — ИИ-инфраструктура
- **Этап 5** — модель данных и хранение
- **Этап 6** — качество оценки (Writing / Speaking / Diagnostic / TOEFL)
- **Этап 7** — продукт и конверсия
- **Этап 8** — дизайн и доступность
- **Этап 9** — удержание и локализация
- **Этап 10** — тесты и мониторинг

---

## A. Роли и авторизация

1. **Захардкоженные email администраторов и безусловное повышение прав по email**
   - **Где:** `src/db/users.ts:36-40`, `src/db/users.ts:50-59`
   - **Суть:** `PRIMARY_ADMIN_EMAIL = 'krekker882@gmail.com'` и `DEFAULT_ADMIN_EMAILS = new Set(['krekker882@gmail.com', 'darkpuls08@gmail.com'])` зашиты в код. Функция `resolveUserAccess` автоматически повышает любого пользователя с таким email до `admin` вне зависимости от роли в БД, а для не-primary записей в `DEFAULT_ADMIN_EMAILS` и без обязательной проверки `emailVerified` внутри самой `resolveUserAccess`.
   - **Серьёзность:** `критично`
   - **Этап:** `Этап 2`

2. **WebSocket-авторизация пропускает `email_verified`, `checkRevoked` и передаёт JWT в URL**
   - **Где:** `server/liveCoachBridge.ts:65-83`, `src/middleware/auth.ts:44-74`
   - **Суть:**
     - При WebSocket upgrade на `/ws/live-coach` Firebase ID token передаётся в query-строке `?token=...` (утекает в access-логи прокси, историю и трассировку).
     - `verifyIdToken(token)` вызывается без `checkRevoked = true` как в HTTP (`src/middleware/auth.ts`), так и в WS (`server/liveCoachBridge.ts`).
     - В WS не проверяется `decoded.email_verified` перед выдачей роли/VIP и не передаётся `emailVerified` в `getOrCreateUser(...)` (для `provider.local` fallback на строке 74). При этом VIP-гейт `access.hasVipAccess` в `server/liveCoachBridge.ts:78-83` присутствует (возвращает `403`), но без защиты от подмены/неподтверждённого email.
   - **Серьёзность:** `критично`
   - **Этап:** `Этап 2`

3. **Подмена прогресса, XP и streak через `PUT /api/profile`**
   - **Где:** `server.ts:3795-3797`
   - **Суть:** Маршрут делает поверхностный спред `...db.userProfile, ...body` без фильтрации полей. Клиент может напрямую перезаписать `xp`, `streakDays`, `activityDates`, `lastActiveDate`, `level` и другие серверные метрики.
   - **Серьёзность:** `критично`
   - **Этап:** `Этап 2`

4. **Сломанная роль `manager` и изоляция жалоб по воркспейсам пользователей**
   - **Где:** `src/db/users.ts:97-98`, `src/components/SidebarNav.tsx:326`, `src/App.tsx:1171, 1178, 1247`, `server.ts:507, 518, 559, 574, 634, 645, 681, 707, 2626, 2638, 2965-3009, 4133, 4163`
   - **Суть:**
     - UI (`SidebarNav`, `App`) и почти все `/api/admin/*` маршруты требуют строго `requireAdmin`. Роль `manager` получает бесплатный VIP (`src/db/users.ts:97-98`), но использует лишь один маршрут `PATCH /api/complaints/:id` (`server.ts:2992` через `requireStaff`).
     - При этом жалобы (`complaints`) сохраняются в `user_workspaces.workspace_json` самого студента, а админка (`AdminView`) и `PATCH /api/complaints/:id` читают `readUserDb(req.dbUser!)` — то есть собственный воркспейс админа/менеджера. Межпользовательская модерация жалоб фактически не работает.
   - **Серьёзность:** `важно`
   - **Этап:** `Этап 2` (права) + `Этап 5` (общая таблица жалоб)

5. **Неполное связывание аккаунтов (Google / Apple / GitHub / Email) и отсутствие UX подтверждения почты**
   - **Где:** `src/contexts/AuthContext.tsx:66-67, 104-125, 165-170`
   - **Суть:** При ошибке `auth/account-exists-with-different-credential` выдаётся только текстовое сообщение вместо сценария `fetchSignInMethodsForEmail` / `linkWithCredential`. Метод `signUpWithEmail` вызывает `sendEmailVerification`, глушит ошибки и не показывает баннер статуса верификации или кнопку повторной отправки письма.
   - **Серьёзность:** `важно`
   - **Этап:** `Этап 2`

6. **Полное сканирование таблицы `users` при назначении ролей**
   - **Где:** `src/db/users.ts:415-426`
   - **Суть:** `assignStaffRoleByEmail` загружает всю таблицу `users` в память Node.js для сопоставления `normalizeEmail(u.email)` вместо нормализованного SQL-поиска с индексом.
   - **Серьёзность:** `желательно`
   - **Этап:** `Этап 2`

---

## B. Деньги, VIP и промокоды

1. **Отсутствует платёжный провайдер (PSP): VIP выдаётся по прямому POST без оплаты**
   - **Где:** `server.ts:444-503`, `src/db/users.ts:238-295`
   - **Суть:** `POST /api/billing/subscribe` принимает `{ tier, period, days, chosenUsd, countryCode }`, ограничивает сумму через `clampPlanUsd` и сразу записывает `subscriptionStatus: 'active'` (`source: 'purchase'`) в PostgreSQL без платёжной сессии, проверки вебхука с подписью и ключа идемпотентности. Любой пользователь может активировать VIP бесплатно.
   - **Серьёзность:** `критично`
   - **Этап:** `Этап 3`

2. **Несогласованная защита платных ИИ-эндпоинтов (отсутствует единый VIP/квотный гейт)**
   - **Где:**
     - Защищены VIP: `server.ts:1304` (`compare`), `server.ts:2237-2245` (`generate-version` для моделей), `server.ts:2288` (`contextual-grammar`), `server.ts:2760` (`flashcards/from-drafts`), `server.ts:3529` (`speaking/conversation`), `server.ts:3571` (`speaking/coach/turn-stream`), `server/liveCoachBridge.ts:78-83` (`/ws/live-coach`).
     - Открыты без VIP-гейта: `server.ts:3179` (`speaking/tts`), `server.ts:3208` (`speaking/tts-stream`), `server.ts:3280` (`speaking/turn`), `server.ts:3326` (`speaking/turn-stream`), `server.ts:3450` (`speaking/evaluate`), `server.ts:1220` (`ai/classify-topic`), `server.ts:2824` (`daily-tip/generate`), `server.ts:2440` (`exercises/generate`), `server.ts:2497` (`mastery-quiz/generate`), `server.ts:2665` (`flashcards/generate`), `server.ts:4043` (`toefl/sentence-evaluate`), `server.ts:1303` (одиночный режим `external` Writing).
     - UI: `src/components/WritingWorkspace.tsx:834` показывает замок VIP только на `Compare Both`, но не на `external`.
   - **Суть:** Нет единого серверного middleware/policy-реестра доступа и квот по тарифам (`free` / `sprint` / `pro` / `vip`). Бесплатные пользователи могут безлимитно расходовать дорогостоящие Gemini/TTS вызовы.
   - **Серьёзность:** `критично`
   - **Этап:** `Этап 3`

3. **Тихая поломка модального окна подарка подписки в админке (несовпадение полей API)**
   - **Где:** `src/components/AdminView.tsx:514-519`, `server.ts:525-545`
   - **Суть:** Клиент отправляет `{ tier, period, durationDays, giftNote }` на `POST /api/admin/users/:userId/gift`, а сервер деструктурирует `{ tier, period, days, note }`. Поля `durationDays` и `giftNote` молча теряются — всегда применяются значения по умолчанию (`undefined` дней и заметка `'Подарок от администратора IELTS Lab'`).
   - **Серьёзность:** `критично`
   - **Этап:** `Этап 2` / `Этап 3`

4. **Проблемы безопасности и логики промокодов (перебор, перечисление, стекинг тарифов)**
   - **Где:** `server.ts:609-632`, `src/db/users.ts:531, 769-811, 847-870`, `src/db/schema.ts:166-168`
   - **Суть:** Атомарность инкремента `usedCount < maxUses` и уникальный индекс `promoRedemptions` реализованы корректно, однако:
     - На `POST /api/billing/redeem-promo` отсутствует rate limit (возможен брутфорс, особенно при допустимых кодах от 4 символов `PROMO_CODE_PATTERN = /^[A-Z0-9_-]{4,32}$/`).
     - Разные HTTP-коды (`404`/`400`/`409` в `src/db/users.ts:769-795`) позволяют перебирать существующие коды.
     - При активации дешёвого `sprint`-промокода поверх активной `pro`-подписки продлевается дата окончания с сохранением `pro`-уровня, а `giftedByEmail`/`giftNote` и `subscriptionStatus` перезаписываются.
   - **Серьёзность:** `важно`
   - **Этап:** `Этап 3`

5. **Статические курсы валют в клиентском коде и доверие заголовку `X-User-Country`**
   - **Где:** `src/utils/pricing.ts:43-144, 333-359`, `src/utils/apiFetch.ts:24-26`, `src/middleware/auth.ts:56-61`
   - **Суть:** Курсы валют (`TJS: 10.65`, `RUB: 98.0`, `UZS: 12850` и др.) захардкожены на клиенте без синхронизации, а сервер доверяет клиентскому заголовку `X-User-Country` приоритетнее гео-заголовков прокси (`cf-ipcountry`, `x-appengine-country`). Также отсутствует серверный контроль ценового коридора при PWYW-слайдере (вопрос целесообразности PWYW вынесен владельцу).
   - **Серьёзность:** `важно`
   - **Этап:** `Этап 3` (и `Этап 7` для упаковки тарифов)

---

## C. ИИ-инфраструктура и WebSocket

1. **Нестандартные/кастомные Model ID и фрагментированные вызовы SDK в обход единого клиента**
   - **Где:** `server/gemini.ts:46-47, 103, 460`, `server/liveCoachBridge.ts:18`, `server/speakingGemini.ts:22`, `server/toeflEngine.ts:1362-1368`, `server/diagnosticAi.ts:454, 556-565`
   - **Суть:**
     - Используются ID: `GEMINI_MODEL = 'gemini-4-hydrogen'`, `GEMINI_FAST_MODEL = 'gemini-3.1-flash-lite'`, `LIVE_AUDIO_MODEL = 'gemini-3.8-live'`, `TTS_MODEL = 'gemini-3.8-flash-lite-tts'`. В комментариях `server/gemini.ts:103, 460` отмечено быстрое исчерпание квоты 20 req/day на primary-модели и переключение через process-local флаг `hydrogenQuotaBlockedUntilMs`.
     - `server/toeflEngine.ts` и `server/diagnosticAi.ts` создают собственные экземпляры `new GoogleGenAI(...)`, обходят `withModelFallback`, `trackAiCall`, `hydrogenQuotaBlockedUntilMs`, таймауты и учёт стоимости.
   - **Серьёзность:** `критично`
   - **Этап:** `Этап 4`

2. **Сломанный мультитенантный учёт токенов/стоимости (`pendingUsageRecords`) и неточный расчёт цены**
   - **Где:** `server/gemini.ts:49-80, 2446-2448, 2611-2613`, `server.ts:253-257`, `server/speakingGemini.ts`, `server/liveCoachBridge.ts`, `server/diagnosticAi.ts`, `server/toeflEngine.ts`
   - **Суть:**
     - `pendingUsageRecords` — глобальный массив в памяти; `flushAiUsageIntoDb(db)` сбрасывает ВСЕ накопленные события в воркспейс первого пользователя, вызвавшего сохранение (смешивая статистику разных пользователей и ограничивая лог 120 записями в `workspaceJson.aiUsageLog`).
     - `recordUsageEvent` вообще не вызывается в `speakingGemini.ts`, `liveCoachBridge.ts`, `diagnosticAi.ts`, `toeflEngine.ts` и вспомогательных генераторах `gemini.ts` (`classifyCustomTopicWithAI`, `generatePersonalizedExercisesWithAI`, `generateMasteryQuizWithAI`, `generateDailyTipWithAI`).
     - При фолбэке логируется `params.settings.externalModel || GEMINI_MODEL` вместо фактически сработавшей модели; формула `estimatedCostUsd` (`server/gemini.ts:67`) одна на все модели и игнорирует аудио/TTS тарифы.
   - **Серьёзность:** `критично`
   - **Этап:** `Этап 4`

3. **Летучий in-memory rate limiter и незащищённость WebSocket от злоупотреблений ресурсами**
   - **Где:** `server.ts:175-189`, `server/liveCoachBridge.ts:57, 317-350`
   - **Суть:**
     - `aiRequestLog` — неперезаписываемая/неочищаемая `Map` в памяти (лимит 30 req/min на пользователя без дневных/месячных квот, сбрасывается при рестарте и не работает в мульти-инстансе).
     - `new WebSocketServer({ noServer: true })` не задаёт `maxPayload`, не проверяет `Origin`, не ограничивает число одновременных сессий на пользователя, длительность/idle-таймаут сессии и частоту входящих аудио/текстовых фреймов.
   - **Серьёзность:** `критично`
   - **Этап:** `Этап 2` (rate limit / origin) + `Этап 4` (квоты, сессии и WS-троттлинг)

---

## D. Модель данных и хранение

1. **Монолитный JSONB-блоб `user_workspaces.workspace_json` и дублирующееся хранилище `.data/db.json`**
   - **Где:** `src/db/schema.ts:110-118`, `server/dbStore.ts:130-168`, `server.ts:1123`, `server/store.ts:17-99`
   - **Суть:**
     - В одной JSONB-строке на каждого пользователя дублируются общие справочники (`tasks` с base64-картинками, `mockTests`, `speakingTopics`, `speakingMockTests`, боты `leaderboard`) и растущие без жёсткой нормализации массивы (`submissions` со всеми ревизиями и `sentenceAnalysis`, `errorJournal`, `speakingSessions`, `drafts`, `exercises`, `flashcards`, `complaints`, `aiUsageLog`).
     - Любое автосохранение черновика (`PUT /api/drafts/:key`) или начисление XP читает и перезаписывает весь многомегабайтный JSON целиком. Обновления `seedData.ts` не попадают существующим пользователям.
     - Устаревший файловый `server/store.ts` продолжает сосуществовать рядом с `server/dbStore.ts`.
   - **Серьёзность:** `критично`
   - **Этап:** `Этап 5`

2. **Хранение аудиозаписей (base64 `audioDataUrl`) внутри PostgreSQL JSONB**
   - **Где:** `src/components/SpeakingWorkspace.tsx:709-712`, `server.ts:3488-3491`
   - **Суть:** При включённой опции `storeAudioRecordings` полные base64-записи ответов сохраняются прямо в `speakingSessions[].turns[].audioDataUrl` внутри `workspace_json`. Нет объектного хранилища (GCS/S3), нет политики TTL/удаления старых записей и отдельных лимитов на размер аудиохода.
   - **Серьёзность:** `критично`
   - **Этап:** `Этап 5`

3. **Полное чтение JSONB-строк для лидерборда и процесс-локальная блокировка `withUserLock`**
   - **Где:** `server/dbStore.ts:34-46, 534-540`
   - **Суть:** `buildGlobalLeaderboardFromDb` выбирает полные `workspaceJson` для 50 строк ради извлечения `xp` и `streakDays` и смешивает реальных пользователей с `SEED_LEADERBOARD`. `withUserLock` — `Map` в памяти одного процесса Node.js, который не защищает от гонок при горизонтальном масштабировании.
   - **Серьёзность:** `важно`
   - **Этап:** `Этап 5`

---

## E. Качество оценки (Writing / Speaking / Diagnostic / TOEFL)

1. **Отсутствуют `temperature` и `maxOutputTokens` почти во всех вызовах Gemini**
   - **Где:** `server/gemini.ts:1335-1356, 1540-1561, 1700, 1776, 1848, 2421, 2580`, `server/speakingGemini.ts:358, 513, 631, 722, 789, 846`, `server/toeflEngine.ts:1367` (исключение: `server/diagnosticAi.ts:564`, где задано `temperature: 0.35`)
   - **Суть:** Высокая вариативность выставляемых баллов (band score) между прогонами одного и того же ответа и отсутствие жёсткого ограничения длины вывода.
   - **Серьёзность:** `важно`
   - **Этап:** `Этап 6`

2. **Хрупкий `JSON.parse`, эффект якорения (anchoring) и сдвиг `ThinkingLevel` при фолбэке**
   - **Где:** `server/speakingGemini.ts:372, 546, 577, 594, 645, 736, 805, 864`, `server/gemini.ts:500-520, 1518-1522, 1714, 1790, 1863, 2348`, `server/diagnosticAi.ts:569`, `server/toeflEngine.ts:1421`, `server.ts:2626`
   - **Суть:**
     - Ответы моделей парсятся сырым `JSON.parse` без схемы валидации (риск 500 `SyntaxError` или тихой подстановки `5.5` в Speaking при невалидной структуре).
     - `checkRevisionStreamWithAI` передаёт `previousEval.taskBand` в промпт, создавая смещение оценки.
     - Фолбэк переключает глубину рассуждений `MEDIUM -> LOW -> MINIMAL`, что меняет строгость оценки при отказе основной модели.
     - Внутренняя калибровка (`/api/admin/calibrate` -> `runInternalCalibration`) проверяет только эвристический Internal Examiner — регрессионной калибровки промптов Gemini на эталонных эссе (gold set) нет.
   - **Серьёзность:** `важно`
   - **Этап:** `Этап 6` (промпты и схемы) + `Этап 10` (gold-set регрессия)

3. **Риск prompt injection из-за вставки неэкранированного пользовательского текста**
   - **Где:** `server/diagnosticAi.ts:464, 475`, `server/toeflEngine.ts:1364`, `server/gemini.ts:1686`, `server/speakingGemini.ts:694-702, 792`
   - **Суть:** В отличие от оценки эссе (`<student_essay_untrusted>`), поля `learnerName`, `writingSampleText`, `sentence`, `promptText`, `history`, `typedText`, `utterance` подставляются в промпты напрямую без разделительных тегов и инструкций игнорировать команды внутри пользовательского ввода.
   - **Серьёзность:** `важно`
   - **Этап:** `Этап 6`

---

## F. Сервер, безопасность и клиентский бандл

1. **Отсутствуют `helmet`, `cors`, `compression`, `trust proxy` и глобальный обработчик ошибок Express**
   - **Где:** `package.json`, `server.ts` (инициализация Express и маршруты с `await readUserDb(...)` вне `try/catch`)
   - **Суть:** Нет базовых заголовков безопасности и CSP, не настроена политика CORS, не задан `app.set('trust proxy', 1)` (ломает определение IP за балансировщиком), отсутствует error middleware `(err, req, res, next)` — необработанные промисы примерно в 25 маршрутах могут уронить процесс или вернуть стектрейс.
   - **Серьёзность:** `критично`
   - **Этап:** `Этап 2`

2. **Глобальный лимит JSON `20mb`, отсутствие схемы валидации входа и утечка `err.message`**
   - **Где:** `server.ts:163, 386, 500, 513, 554, 629, 640, 676, 702, 723`, `package.json`
   - **Суть:** Каждый POST/PUT endpoint принимает JSON до `20mb` (вектор для OOM/DoS), нет библиотеки валидации (`zod` или аналог), а внутренние `err.message` возвращаются клиенту в HTTP 500 ответах.
   - **Серьёзность:** `критично`
   - **Этап:** `Этап 2`

3. **SPA fallback перехватывает неизвестные `/api/*` и отсутствует graceful shutdown**
   - **Где:** `server.ts:4201-4203`
   - **Суть:** `app.get('*', ...)` в production отдаёт `index.html` вместо JSON `404` для несуществующих `/api/*` маршрутов. Нет обработчиков `SIGTERM`/`SIGINT` для корректного закрытия HTTP-сервера, WebSocket и пула PostgreSQL.
   - **Серьёзность:** `важно`
   - **Этап:** `Этап 2`

4. **Аудит клиентского бандла на утечку секретов**
   - **Где:** `src/lib/firebase.ts:8`, `server.ts`, `server/*`
   - **Суть:** `GEMINI_API_KEY` и прочие приватные секреты используются только на сервере и не попадают в клиентский бандл (`VITE_*`). На клиенте присутствует лишь стандартная публичная конфигурация Firebase (`firebase-applet-config.json`). Опасных `dangerouslySetInnerHTML` с пользовательским вводом по проекту не обнаружено.
   - **Серьёзность:** `желательно` (регулярная автопроверка в CI)
   - **Этап:** `Этап 10`

---

## G. Дизайн, доступность, продукт, локализация и тесты

1. **Тяжёлые глобальные CSS-селекторы, постоянный `backdrop-filter` и фоновые GPU-анимации**
   - **Где:** `src/index.css:75-333, 520-564, 654-671`
   - **Суть:** Универсальные селекторы по атрибутам (`[class*="bg-white"][class*="rounded-xl|2xl|3xl"]`, `[role="progressbar"] > div::after`) навешивают `backdrop-filter: blur(22px)` и бесконечный `liquidMeniscusSweep` на десятки элементов; `LiquidGlassBackdrop` непрерывно анимирует 9 размытых слоёв и mouse tracking. Это нагружает мобильные GPU и требует `!important`-переопределений в режиме повышенного контраста.
   - **Серьёзность:** `важно`
   - **Этап:** `Этап 8`

2. **Проблемы контраста и скрытие ключевых элементов на мобильных устройствах**
   - **Где:** `src/components/SidebarNav.tsx:93-119, 204, 211, 260, 311, 389-467, 541`, `src/components/AdminView.tsx:759-785`
   - **Суть:**
     - Приглушённый текст (`text-slate-400`/`slate-300`) на полупрозрачном стекле и мелкие белые бейджи на `#FF4B3A` (~3.35:1) не дотягивают до WCAG AA (`4.5:1`).
     - `TopContextBar` скрыт классом `hidden lg:flex`, из-за чего на мобильных экранах пропадают индикатор серии (`Learning Streak`), статус VIP, переход в Writing Mock и заголовок экрана.
     - Навигация перегружена: 13 пунктов в боковом меню и 10 вкладок в `AdminView`.
   - **Серьёзность:** `важно`
   - **Этап:** `Этап 8`

3. **Конверсия, витрина VIP и отсутствие продуктовой аналитики воронки**
   - **Где:** `src/components/SubscriptionPricingView.tsx:162-171`, `src/components/WritingWorkspace.tsx:834`, `server.ts:354-370`
   - **Суть:** Нет воронки/событий конверсии, нет триала/ограниченного бесплатного предпросмотра VIP-результатов, несогласованы точки апселла (например, `External AI` в Writing не имеет замка в UI).
   - **Серьёзность:** `важно`
   - **Этап:** `Этап 7`

4. **Смешанная локализация (RU/EN) и расхождение часовых поясов для `streak`**
   - **Где:** `src/components/SidebarNav.tsx:104-118`, `src/components/WritingWorkspace.tsx:785-830`, `index.html:2, 6`, `server.ts:742, 2835`, `server/dbStore.ts:528`
   - **Суть:** Интерфейс смешивает русский и английский (включая заголовок `<title>` `IELTS Writing Lab` в `index.html` при названии сервиса `IELTS Writing & Speaking Lab`). Даты активности и streak считаются по UTC (`toISOString().slice(0, 10)`), что сбивает серию у пользователей в локальных часовых поясах (например, UTC+5 в Таджикистане).
   - **Серьёзность:** `желательно`
   - **Этап:** `Этап 9`

5. **Полное отсутствие автоматических тестов, структурированного логирования и readiness-проверки БД**
   - **Где:** `package.json:6-13`, `server.ts` (только `/api/ai/health`)
   - **Суть:** В проекте 0 тестов и 0 тест-раннеров (нет Vitest/Jest/Playwright), нет структурированного логгера и мониторинга ошибок, нет `/api/healthz` с проверкой доступности PostgreSQL.
   - **Серьёзность:** `критично`
   - **Этап:** `Этап 10`

---

## Открытые вопросы владельцу (невозможно определить по коду)

1. Какой платёжный провайдер (PSP) подключаем в **Этапе 3** (Stripe, Paddle, LemonSqueezy, ЮKassa, локальный эквайринг РТ и др.) и нужно ли сохранять слайдер «выбери цену сам» (PWYW) или переходить к фиксированным тарифам с протекцией минимальной цены?
2. Являются ли `gemini-4-hydrogen`, `gemini-3.1-flash-lite`, `gemini-3.8-live` и `gemini-3.8-flash-lite-tts` осознанными рабочими алиасами среды AI Studio, или в **Этапе 4** переводим конфигурацию на стандартные публичные Gemini model ID через переменные окружения?
3. Какие именно разделы админ-панели и операции должны быть доступны роли `manager` (только модерация жалоб и просмотр, или также выдача подарков/промокодов)?
4. Какой режим в Firebase Authentication включён сейчас в консоли проекта: *One account per email address* или *Multiple accounts per email address*? (От этого зависит стратегия связывания Google / Apple / GitHub / Email в **Этапе 2**.)
5. Есть ли доступный бакет объектного хранения (Google Cloud Storage / S3 / R2) для переноса аудиозаписей Speaking из PostgreSQL в **Этапе 5**, и какой срок хранения (TTL) записей пользователей утверждаем?
6. Какие домены продакшена и превью должны быть разрешены в политике CORS и CSP в **Этапе 2**?
