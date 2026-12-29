// Public marketing copy. Every visible string on the homepage, in both languages.
//
// Claims are limited to what the pipeline does today: the capability list in src/lib/edit/settings.js
// is the source of truth for what is applied and what is still planned.

export const marketingEn = {
  "mk.meta.title": "Samara Studio — AI video editing that understands your footage",
  "mk.meta.description":
    "Upload your video and let Samara Studio find the important moments, cut the dead time and build a polished edit. Review it, download it, publish it.",

  "mk.nav.how": "How it works",
  "mk.nav.features": "Features",
  "mk.nav.pricing": "Pricing",
  "mk.nav.faq": "FAQ",
  "mk.nav.login": "Log in",
  "mk.nav.cta": "Start editing",
  "mk.nav.workspace": "Open workspace",
  "mk.nav.menu": "Menu",

  "mk.hero.line1": "Your videos.",
  "mk.hero.line2": "Edited by AI.",
  "mk.hero.line3": "Ready to publish.",
  "mk.hero.body":
    "Upload your footage and let Samara Studio understand the content, identify the important moments and create a polished edit automatically. Less time editing. More time creating.",
  "mk.hero.cta": "Start editing for free",
  "mk.hero.secondary": "See how it works",
  "mk.hero.reassure": "No editing experience required.",
  "mk.hero.privacy":
    "Your footage is analysed on a private machine. No third-party AI service ever sees it.",

  "mk.preview.label": "Interface preview",
  "mk.preview.moments": "7 moments selected",
  "mk.preview.removed": "3 pauses removed",
  "mk.preview.caption": "the part everyone remembers",
  "mk.preview.video": "Video",
  "mk.preview.audio": "Audio",
  "mk.preview.text": "Captions",
  "mk.preview.duration": "1:38 edited from 4:12",
  "mk.preview.play": "Play",

  "mk.how.eyebrow": "How it works",
  "mk.how.title": "From raw footage to finished video in three steps.",
  "mk.how.lead": "No timeline to learn, no plugins to install, no render farm to babysit.",
  "mk.how.step1.title": "Upload your video",
  "mk.how.step1.body":
    "Drop in a clip from your phone, camera or screen recording. The upload runs in the browser and resumes where it stopped if the connection drops.",
  "mk.how.step2.title": "AI understands your content",
  "mk.how.step2.body":
    "Samara transcribes the speech, finds the scene boundaries and marks the moments that carry the story. Everything else becomes a candidate for removal.",
  "mk.how.step3.title": "Get your edited video",
  "mk.how.step3.body":
    "Review the proposed cut, change anything you disagree with in the timeline, then render and download the finished file.",
  "mk.how.cta": "Create your free account",

  "mk.features.eyebrow": "Features",
  "mk.features.title": "More than automatic cuts.",
  "mk.features.lead":
    "This is what the pipeline actually does today. Options that are visible in the interface but not yet applied by the engine are listed separately, not mixed in.",
  "mk.features.available": "Available now",
  "mk.features.planned": "Coming next",
  "mk.features.plannedNote":
    "Visible in the interface and marked as planned, so nothing is silently ignored.",
  "mk.features.f1.title": "Speech-aware editing",
  "mk.features.f1.body":
    "The transcript drives the cut. Pauses, false starts and repeated sentences are found in the words, not guessed from the waveform.",
  "mk.features.f2.title": "Intelligent moment selection",
  "mk.features.f2.body":
    "The planner scores what is being said and keeps the sections that carry the point of the video, in the order that makes sense.",
  "mk.features.f3.title": "Dead time removed",
  "mk.features.f3.body":
    "Long silences and empty stretches are cut away while meaningful speech stays intact.",
  "mk.features.f4.title": "Scene-aware structure",
  "mk.features.f4.body":
    "Detected scene changes keep the cuts on visual boundaries instead of landing in the middle of a movement.",
  "mk.features.f5.title": "Captions from the transcript",
  "mk.features.f5.body":
    "Captions are generated from the same transcript the cut is built on, and can be switched on or off for each video.",
  "mk.features.f6.title": "A real timeline",
  "mk.features.f6.body":
    "Every result is an editable multi-track timeline: split, trim, reorder, add text, adjust audio. You are never locked into the automatic cut.",
  "mk.features.f7.title": "Format and framing",
  "mk.features.f7.body":
    "Choose 9:16, 16:9, 1:1 or 4:5 and 1080p output before the edit runs, so the result fits where you publish it.",

  "mk.features.p1": "Automatic background music chosen per mood",
  "mk.features.p2": "Automatic zoom and camera movement on emphasis",
  "mk.features.p3": "Styled caption presets: word-by-word highlights, outlines, brand colours",
  "mk.features.p4": "Generated titles, media cards and callouts",
  "mk.features.p5": "Rendering above 1080p",
  "mk.features.p6": "Online card payment inside the app",

  "mk.before.eyebrow": "Before and after",
  "mk.before.title": "See the difference.",
  "mk.before.lead": "The same recording, before and after the planner runs.",
  "mk.before.original": "Original",
  "mk.before.originalMeta": "4:12 · 11 pauses · 4 false starts",
  "mk.before.edited": "Edited",
  "mk.before.editedMeta": "1:38 · 3 pauses kept for timing",
  "mk.before.changesTitle": "What the AI changed",
  "mk.before.c1": "Removed 8 of 11 pauses",
  "mk.before.c2": "Cut 4 false starts and one repeated sentence",
  "mk.before.c3": "Kept the 6 strongest moments, in order",
  "mk.before.c4": "Aligned captions to the new cut",
  "mk.before.disclaimer":
    "Demonstration preview: an illustrative timeline, not a customer project. Your result depends on the footage you upload.",

  "mk.audience.eyebrow": "Who it is for",
  "mk.audience.title": "Made for people who create video.",
  "mk.audience.lead":
    "If you publish regularly, the editing is the part that eats the week. That is the part Samara takes over.",
  "mk.audience.a1.title": "Content creators",
  "mk.audience.a1.body":
    "Turn a long recording into a short, paced edit without opening a timeline every evening.",
  "mk.audience.a2.title": "Businesses and marketing teams",
  "mk.audience.a2.body":
    "Get consistent product and founder videos out on a schedule without a video editor on retainer.",
  "mk.audience.a3.title": "Agencies and social managers",
  "mk.audience.a3.body":
    "Process a client's raw footage quickly, then refine the details in the editor before delivery.",
  "mk.audience.a4.title": "Professionals on camera",
  "mk.audience.a4.body":
    "Coaches, consultants and speakers who record often and need the clean version, not a project file.",

  "mk.pricing.eyebrow": "Pricing",
  "mk.pricing.title": "Simple pricing. More videos for your budget.",
  "mk.pricing.lead":
    "Prepaid packages of finished videos. One credit per video: held while it processes, charged only when the video is done.",
  "mk.pricing.perVideo": "per video",
  "mk.pricing.videos": "{n} finished videos",
  "mk.pricing.trial": "Free",
  "mk.pricing.trialNote": "One video, new accounts only",
  "mk.pricing.choose": "Choose {plan}",
  "mk.pricing.startFree": "Start free",
  "mk.pricing.popular": "Most chosen",
  "mk.pricing.currencyNote":
    "Rouble prices are shown to Russian visitors, dollar prices to English visitors. The two are set separately — never converted.",
  "mk.pricing.paymentNote":
    "Card payment is being connected. Until it is live, an order is saved and settled by the studio; no card is charged in the app.",
  "mk.pricing.validity": "Credits valid for {days} days",

  "mk.why.eyebrow": "Why Samara",
  "mk.why.title": "Professional editing without the editing workload.",
  "mk.why.lead":
    "Most tools make you faster at a job you still have to do. Samara does the first pass, and leaves the judgement to you.",
  "mk.why.p1.title": "It understands the content",
  "mk.why.p1.body":
    "The cut is planned from the transcript and the scenes, not from volume levels alone.",
  "mk.why.p2.title": "Less manual work",
  "mk.why.p2.body":
    "The first draft arrives already assembled. You adjust what you disagree with instead of starting from zero.",
  "mk.why.p3.title": "In the browser",
  "mk.why.p3.body":
    "Upload, review and edit from any modern browser. Nothing to install on your machine.",
  "mk.why.p4.title": "Transparent credits",
  "mk.why.p4.body":
    "You see the cost before the job starts, and a failed job does not cost you a credit.",
  "mk.why.p5.title": "Private by default",
  "mk.why.p5.body":
    "Footage is stored privately, access is signed per account, and the analysis runs on a machine the studio controls.",
  "mk.why.p6.title": "Made for repeat work",
  "mk.why.p6.body":
    "Presets for social, interviews, cinematic and marketing edits, so the tenth video is as quick as the first.",

  "mk.faq.title": "Questions, answered.",
  "mk.faq.lead": "Straight answers, including what is not ready yet.",
  "mk.faq.q1": "What is Samara Studio?",
  "mk.faq.a1":
    "An AI video editing service in the browser. You upload footage, the system transcribes and analyses it, proposes an edit, and you review it before rendering the final file.",
  "mk.faq.q2": "How does automatic video editing work?",
  "mk.faq.a2":
    "The audio is transcribed, scene changes are detected, and a planner selects the passages worth keeping. That plan becomes a real multi-track timeline you can edit, and the final video is rendered from it.",
  "mk.faq.q3": "Do I need editing experience?",
  "mk.faq.a3":
    "No. The default flow is upload, choose a style, produce. The timeline is there if you want to change something, and you never have to open it.",
  "mk.faq.q4": "What video formats are supported?",
  "mk.faq.a4":
    "MP4, MOV, MKV, WebM and AVI for video, plus MP3, WAV, M4A, AAC, FLAC and OGG for audio-only material. The upload page checks the file before it starts.",
  "mk.faq.q5": "How long does processing take?",
  "mk.faq.a5":
    "It depends on the length of the footage and the queue, and no exact time is promised. Jobs run on the studio's own processing machine, so a job waits in the queue until that machine is available.",
  "mk.faq.q6": "Can I review my edited video?",
  "mk.faq.a6":
    "Yes. Every edit arrives as a proposal: the opening hook, the selected sections, what was removed and the captions. You can request changes or approve it, and rendering the final video requires your approval.",
  "mk.faq.q7": "How does pricing and the credit system work?",
  "mk.faq.a7":
    "You buy a package of credits. One credit covers one finished video. The credit is held while the video is processing and charged only when it completes; a failed or cancelled job costs nothing.",
  "mk.faq.q8": "Can I cancel or change my plan?",
  "mk.faq.a8":
    "Packages are prepaid bundles of credits rather than a subscription, so there is nothing recurring to cancel. An order that has not been settled can be cancelled from your account.",
  "mk.faq.q9": "Are my uploaded videos private?",
  "mk.faq.a9":
    "Yes. Files are stored privately and served through short-lived signed links tied to your account. Analysis and rendering happen on the studio's own machine, not on a third-party AI service.",
  "mk.faq.q10": "Can I use Samara Studio for business and commercial content?",
  "mk.faq.a10":
    "Yes. Client work, product videos and social campaigns are all fine. You are responsible for having the rights to the footage you upload.",

  "mk.final.title": "Ready to spend less time editing?",
  "mk.final.body": "Create your account, upload your first video and experience a simpler way to edit.",
  "mk.final.cta": "Start editing for free",
  "mk.final.login": "Already have an account?",
  "mk.final.loginCta": "Log in",

  "mk.footer.desc": "AI video editing for people who would rather be creating than cutting.",
  "mk.footer.product": "Product",
  "mk.footer.account": "Account",
  "mk.footer.legal": "Legal",
  "mk.footer.privacy": "Privacy Policy",
  "mk.footer.terms": "Terms of Service",
  "mk.footer.contact": "Contact",
  "mk.footer.rights": "© 2026 Samara Studio. All rights reserved.",
  "mk.footer.language": "Language",

  "mk.legal.updated": "Last updated 29 December 2026",
  "mk.legal.privacy.title": "Privacy Policy",
  "mk.legal.privacy.lead":
    "This page describes how Samara Studio handles your data today. It is being finalised with legal review; where it is incomplete, we would rather say so than publish a promise we cannot keep.",
  "mk.legal.privacy.p1.title": "What we store",
  "mk.legal.privacy.p1.body":
    "Your account email and name, the videos and audio you upload, the projects, edits, captions and comments you create, and the records of credits and orders on your account.",
  "mk.legal.privacy.p2.title": "Where it is stored",
  "mk.legal.privacy.p2.body":
    "Files are kept in private object storage and are served only through short-lived signed links issued to your signed-in account. Application records are held in the app's database.",
  "mk.legal.privacy.p3.title": "How it is processed",
  "mk.legal.privacy.p3.body":
    "Transcription, scene analysis and rendering run on a processing machine controlled by the studio. Your footage is not sent to a third-party AI provider.",
  "mk.legal.privacy.p4.title": "Your controls",
  "mk.legal.privacy.p4.body":
    "You can delete a project and its media from your account, which removes the stored objects. To request an export or deletion of your account records, contact us.",
  "mk.legal.privacy.p5.title": "Contact",
  "mk.legal.privacy.p5.body": "Questions about your data:",

  "mk.legal.terms.title": "Terms of Service",
  "mk.legal.terms.lead":
    "The short version of how the service works and what we each agree to. It is being finalised with legal review.",
  "mk.legal.terms.p1.title": "The service",
  "mk.legal.terms.p1.body":
    "Samara Studio analyses footage you upload and proposes an edit, which you can adjust and render. Processing runs on the studio's own machine, so jobs are queued and no exact turnaround time is promised.",
  "mk.legal.terms.p2.title": "Your content",
  "mk.legal.terms.p2.body":
    "You keep ownership of everything you upload. You confirm you have the rights to use it, including the people appearing in it, and you grant us the permission needed to process it for you.",
  "mk.legal.terms.p3.title": "Credits and orders",
  "mk.legal.terms.p3.body":
    "Packages are prepaid bundles of credits, one credit per finished video. A credit is held while a video processes and charged only when it completes. Card payment is not yet connected: orders are saved and settled by the studio.",
  "mk.legal.terms.p4.title": "Acceptable use",
  "mk.legal.terms.p4.body":
    "Do not upload material you have no right to use, or content that is unlawful. We may suspend an account that does.",
  "mk.legal.terms.p5.title": "Contact",
  "mk.legal.terms.p5.body": "Questions about these terms:",
};

export const marketingRu = {
  "mk.meta.title": "Samara Studio — ИИ-монтаж, который понимает ваш материал",
  "mk.meta.description":
    "Загрузите видео — Samara Studio найдёт важные моменты, уберёт пустоты и соберёт аккуратный монтаж. Проверьте, скачайте, публикуйте.",

  "mk.nav.how": "Как это работает",
  "mk.nav.features": "Возможности",
  "mk.nav.pricing": "Цены",
  "mk.nav.faq": "Вопросы",
  "mk.nav.login": "Войти",
  "mk.nav.cta": "Начать монтаж",
  "mk.nav.workspace": "Открыть кабинет",
  "mk.nav.menu": "Меню",

  "mk.hero.line1": "Ваши видео.",
  "mk.hero.line2": "Монтаж от ИИ.",
  "mk.hero.line3": "Готово к публикации.",
  "mk.hero.body":
    "Загрузите материал — Samara Studio поймёт содержание, найдёт важные моменты и соберёт готовый монтаж. Меньше времени на склейки, больше на съёмку.",
  "mk.hero.cta": "Начать монтаж бесплатно",
  "mk.hero.secondary": "Как это работает",
  "mk.hero.reassure": "Опыт монтажа не нужен.",
  "mk.hero.privacy":
    "Материал обрабатывается на приватной машине студии. Сторонние ИИ-сервисы его не видят.",

  "mk.preview.label": "Превью интерфейса",
  "mk.preview.moments": "Выбрано 7 моментов",
  "mk.preview.removed": "Убрано 3 паузы",
  "mk.preview.caption": "тот самый момент",
  "mk.preview.video": "Видео",
  "mk.preview.audio": "Звук",
  "mk.preview.text": "Субтитры",
  "mk.preview.duration": "1:38 из 4:12",
  "mk.preview.play": "Воспроизвести",

  "mk.how.eyebrow": "Как это работает",
  "mk.how.title": "От исходника до готового видео за три шага.",
  "mk.how.lead": "Не нужно учить таймлайн, ставить плагины и следить за рендер-фермой.",
  "mk.how.step1.title": "Загрузите видео",
  "mk.how.step1.body":
    "Перетащите файл с телефона, камеры или записи экрана. Загрузка идёт в браузере и продолжается с того же места, если связь оборвалась.",
  "mk.how.step2.title": "ИИ понимает материал",
  "mk.how.step2.body":
    "Samara расшифровывает речь, находит границы сцен и отмечает моменты, в которых есть суть. Всё остальное становится кандидатом на удаление.",
  "mk.how.step3.title": "Получите готовое видео",
  "mk.how.step3.body":
    "Проверьте предложенный монтаж, поправьте то, с чем не согласны, в таймлайне — и отрендерьте готовый файл.",
  "mk.how.cta": "Создать бесплатный аккаунт",

  "mk.features.eyebrow": "Возможности",
  "mk.features.title": "Больше, чем автоматические склейки.",
  "mk.features.lead":
    "Здесь только то, что движок действительно делает сейчас. Опции, которые видны в интерфейсе, но пока не применяются, вынесены отдельно.",
  "mk.features.available": "Доступно сейчас",
  "mk.features.planned": "Скоро",
  "mk.features.plannedNote":
    "Видны в интерфейсе и помечены как запланированные — ничего не игнорируется молча.",
  "mk.features.f1.title": "Монтаж по речи",
  "mk.features.f1.body":
    "Склейки строятся по расшифровке. Паузы, оговорки и повторы находятся в словах, а не угадываются по громкости.",
  "mk.features.f2.title": "Отбор важных моментов",
  "mk.features.f2.body":
    "Планировщик оценивает смысл сказанного и оставляет фрагменты, в которых есть суть, в правильном порядке.",
  "mk.features.f3.title": "Пустоты убраны",
  "mk.features.f3.body":
    "Длинные паузы и пустые участки вырезаются, а содержательная речь остаётся целой.",
  "mk.features.f4.title": "Структура по сценам",
  "mk.features.f4.body":
    "Найденные смены сцен держат склейки на визуальных границах, а не посреди движения.",
  "mk.features.f5.title": "Субтитры из расшифровки",
  "mk.features.f5.body":
    "Субтитры собираются из той же расшифровки, по которой строится монтаж, и включаются для каждого видео отдельно.",
  "mk.features.f6.title": "Настоящий таймлайн",
  "mk.features.f6.body":
    "Результат — редактируемый многодорожечный таймлайн: разрезать, обрезать, переставить, добавить текст, поправить звук. Автоматический монтаж вас не запирает.",
  "mk.features.f7.title": "Формат и кадр",
  "mk.features.f7.body":
    "Выберите 9:16, 16:9, 1:1 или 4:5 и вывод 1080p до запуска — чтобы результат подходил площадке.",

  "mk.features.p1": "Автоматическая фоновая музыка под настроение",
  "mk.features.p2": "Автоматический зум и движение камеры на акцентах",
  "mk.features.p3": "Готовые стили субтитров: подсветка по словам, обводка, фирменные цвета",
  "mk.features.p4": "Сгенерированные заголовки, медиакарточки и выноски",
  "mk.features.p5": "Рендер выше 1080p",
  "mk.features.p6": "Оплата картой прямо в приложении",

  "mk.before.eyebrow": "До и после",
  "mk.before.title": "Почувствуйте разницу.",
  "mk.before.lead": "Одна и та же запись до и после работы планировщика.",
  "mk.before.original": "Исходник",
  "mk.before.originalMeta": "4:12 · 11 пауз · 4 оговорки",
  "mk.before.edited": "После монтажа",
  "mk.before.editedMeta": "1:38 · 3 паузы оставлены для ритма",
  "mk.before.changesTitle": "Что изменил ИИ",
  "mk.before.c1": "Убрано 8 пауз из 11",
  "mk.before.c2": "Вырезаны 4 оговорки и один повтор",
  "mk.before.c3": "Оставлены 6 сильнейших моментов по порядку",
  "mk.before.c4": "Субтитры выровнены по новому монтажу",
  "mk.before.disclaimer":
    "Демонстрационное превью: иллюстративный таймлайн, а не проект клиента. Результат зависит от вашего материала.",

  "mk.audience.eyebrow": "Для кого",
  "mk.audience.title": "Для тех, кто снимает видео.",
  "mk.audience.lead":
    "Если вы публикуетесь регулярно, монтаж съедает неделю. Именно эту часть Samara берёт на себя.",
  "mk.audience.a1.title": "Авторы и блогеры",
  "mk.audience.a1.body":
    "Превращайте длинную запись в короткий монтаж с ритмом, не открывая таймлайн каждый вечер.",
  "mk.audience.a2.title": "Компании и маркетинг",
  "mk.audience.a2.body":
    "Выпускайте продуктовые и экспертные видео по графику без штатного видеомонтажёра.",
  "mk.audience.a3.title": "Агентства и SMM",
  "mk.audience.a3.body":
    "Быстро обрабатывайте материал клиента, доводите детали в редакторе и отдавайте готовое.",
  "mk.audience.a4.title": "Эксперты в кадре",
  "mk.audience.a4.body":
    "Коучи, консультанты и спикеры, которые много записывают и хотят получить чистый результат, а не проект.",

  "mk.pricing.eyebrow": "Цены",
  "mk.pricing.title": "Простые цены. Больше видео за те же деньги.",
  "mk.pricing.lead":
    "Пакеты готовых видео. Один кредит на видео: резервируется на время обработки и списывается только после завершения.",
  "mk.pricing.perVideo": "за видео",
  "mk.pricing.videos": "{n} готовых видео",
  "mk.pricing.trial": "Бесплатно",
  "mk.pricing.trialNote": "Одно видео, только для новых аккаунтов",
  "mk.pricing.choose": "Выбрать {plan}",
  "mk.pricing.startFree": "Начать бесплатно",
  "mk.pricing.popular": "Выбирают чаще",
  "mk.pricing.currencyNote":
    "Российским посетителям показываются цены в рублях, англоязычным — в долларах. Это отдельные цены, а не пересчёт по курсу.",
  "mk.pricing.paymentNote":
    "Оплата картой подключается. Пока она не запущена, заказ сохраняется и рассчитывается студией; карта в приложении не списывается.",
  "mk.pricing.validity": "Кредиты действуют {days} дней",

  "mk.why.eyebrow": "Почему Samara",
  "mk.why.title": "Профессиональный монтаж без монтажной нагрузки.",
  "mk.why.lead":
    "Большинство инструментов ускоряют работу, которую всё равно нужно делать. Samara делает первый проход, а решение оставляет вам.",
  "mk.why.p1.title": "Понимает содержание",
  "mk.why.p1.body":
    "Монтаж планируется по расшифровке и сценам, а не только по уровню громкости.",
  "mk.why.p2.title": "Меньше ручной работы",
  "mk.why.p2.body":
    "Черновик приходит уже собранным. Вы правите то, с чем не согласны, вместо того чтобы начинать с нуля.",
  "mk.why.p3.title": "В браузере",
  "mk.why.p3.body": "Загрузка, проверка и правки — в любом современном браузере. Ничего не нужно ставить.",
  "mk.why.p4.title": "Прозрачные кредиты",
  "mk.why.p4.body":
    "Стоимость видна до запуска, а неудачное задание не списывает кредит.",
  "mk.why.p5.title": "Приватно по умолчанию",
  "mk.why.p5.body":
    "Материал хранится приватно, доступ — по подписанным ссылкам для вашего аккаунта, анализ идёт на машине студии.",
  "mk.why.p6.title": "Для повторяющейся работы",
  "mk.why.p6.body":
    "Пресеты для соцсетей, интервью, кино и маркетинга: десятое видео делается так же быстро, как первое.",

  "mk.faq.title": "Ответы на вопросы.",
  "mk.faq.lead": "Без обтекаемых формулировок — включая то, что ещё не готово.",
  "mk.faq.q1": "Что такое Samara Studio?",
  "mk.faq.a1":
    "Сервис ИИ-монтажа в браузере. Вы загружаете материал, система расшифровывает и анализирует его, предлагает монтаж, а вы проверяете результат и запускаете рендер.",
  "mk.faq.q2": "Как работает автоматический монтаж?",
  "mk.faq.a2":
    "Звук расшифровывается, находятся смены сцен, планировщик отбирает фрагменты, которые стоит оставить. Из этого плана собирается настоящий многодорожечный таймлайн, по которому рендерится видео.",
  "mk.faq.q3": "Нужен ли опыт монтажа?",
  "mk.faq.a3":
    "Нет. Базовый сценарий: загрузить, выбрать стиль, запустить. Таймлайн доступен, если захотите что-то изменить, но открывать его не обязательно.",
  "mk.faq.q4": "Какие форматы поддерживаются?",
  "mk.faq.a4":
    "Видео: MP4, MOV, MKV, WebM, AVI. Только звук: MP3, WAV, M4A, AAC, FLAC, OGG. Страница загрузки проверяет файл до начала.",
  "mk.faq.q5": "Сколько идёт обработка?",
  "mk.faq.a5":
    "Зависит от длины материала и очереди, точное время не обещается. Задания выполняются на собственной машине студии, поэтому задание ждёт в очереди, пока машина свободна.",
  "mk.faq.q6": "Можно ли проверить видео перед финалом?",
  "mk.faq.a6":
    "Да. Каждый монтаж приходит как предложение: хук в начале, выбранные фрагменты, удалённое и субтитры. Можно попросить правки или утвердить, и рендер финального видео требует утверждения.",
  "mk.faq.q7": "Как устроены цены и кредиты?",
  "mk.faq.a7":
    "Вы покупаете пакет кредитов. Один кредит — одно готовое видео. Кредит резервируется на время обработки и списывается только при успешном завершении; неудачное или отменённое задание ничего не стоит.",
  "mk.faq.q8": "Можно ли отменить или сменить пакет?",
  "mk.faq.a8":
    "Пакеты — это предоплаченные наборы кредитов, а не подписка, поэтому отменять регулярные списания нечего. Неоплаченный заказ можно отменить в аккаунте.",
  "mk.faq.q9": "Мои видео хранятся приватно?",
  "mk.faq.a9":
    "Да. Файлы лежат в приватном хранилище и выдаются по короткоживущим подписанным ссылкам для вашего аккаунта. Анализ и рендер идут на машине студии, а не в стороннем ИИ-сервисе.",
  "mk.faq.q10": "Можно использовать для бизнеса и коммерческого контента?",
  "mk.faq.a10":
    "Да. Работа с клиентами, продуктовые видео и кампании в соцсетях — всё подходит. Ответственность за права на загруженный материал остаётся на вас.",

  "mk.final.title": "Готовы тратить меньше времени на монтаж?",
  "mk.final.body": "Создайте аккаунт, загрузите первое видео и попробуйте более простой способ монтажа.",
  "mk.final.cta": "Начать монтаж бесплатно",
  "mk.final.login": "Уже есть аккаунт?",
  "mk.final.loginCta": "Войти",

  "mk.footer.desc": "ИИ-монтаж для тех, кто предпочитает создавать, а не склеивать.",
  "mk.footer.product": "Продукт",
  "mk.footer.account": "Аккаунт",
  "mk.footer.legal": "Документы",
  "mk.footer.privacy": "Политика конфиденциальности",
  "mk.footer.terms": "Условия использования",
  "mk.footer.contact": "Связаться",
  "mk.footer.rights": "© 2026 Samara Studio. Все права защищены.",
  "mk.footer.language": "Язык",

  "mk.legal.updated": "Обновлено 29 декабря 2026",
  "mk.legal.privacy.title": "Политика конфиденциальности",
  "mk.legal.privacy.lead":
    "Здесь описано, как Samara Studio обращается с данными сегодня. Документ дорабатывается с юристом; если он неполон, лучше сказать об этом, чем публиковать обещание, которое мы не выполним.",
  "mk.legal.privacy.p1.title": "Что мы храним",
  "mk.legal.privacy.p1.body":
    "Email и имя аккаунта, загруженные видео и аудио, созданные проекты, монтаж, субтитры и комментарии, а также записи о кредитах и заказах на вашем аккаунте.",
  "mk.legal.privacy.p2.title": "Где это хранится",
  "mk.legal.privacy.p2.body":
    "Файлы лежат в приватном объектном хранилище и выдаются только по короткоживущим подписанным ссылкам для вашего авторизованного аккаунта. Записи приложения хранятся в базе данных сервиса.",
  "mk.legal.privacy.p3.title": "Как это обрабатывается",
  "mk.legal.privacy.p3.body":
    "Расшифровка, анализ сцен и рендер выполняются на машине обработки, которой управляет студия. Материал не отправляется стороннему ИИ-провайдеру.",
  "mk.legal.privacy.p4.title": "Ваши возможности",
  "mk.legal.privacy.p4.body":
    "Вы можете удалить проект и его медиа в аккаунте — вместе с ними удаляются и объекты в хранилище. Для выгрузки или удаления записей аккаунта напишите нам.",
  "mk.legal.privacy.p5.title": "Контакты",
  "mk.legal.privacy.p5.body": "Вопросы о данных:",

  "mk.legal.terms.title": "Условия использования",
  "mk.legal.terms.lead":
    "Коротко о том, как работает сервис и о чём мы договариваемся. Документ дорабатывается с юристом.",
  "mk.legal.terms.p1.title": "Сервис",
  "mk.legal.terms.p1.body":
    "Samara Studio анализирует загруженный материал и предлагает монтаж, который можно поправить и отрендерить. Обработка идёт на машине студии, поэтому задания стоят в очереди и точное время не гарантируется.",
  "mk.legal.terms.p2.title": "Ваш контент",
  "mk.legal.terms.p2.body":
    "Права на загруженный материал остаются у вас. Вы подтверждаете, что вправе его использовать, включая людей в кадре, и разрешаете нам обработать его для вас.",
  "mk.legal.terms.p3.title": "Кредиты и заказы",
  "mk.legal.terms.p3.body":
    "Пакеты — предоплаченные наборы кредитов, один кредит на готовое видео. Кредит резервируется на время обработки и списывается только при завершении. Оплата картой пока не подключена: заказы сохраняются и рассчитываются студией.",
  "mk.legal.terms.p4.title": "Допустимое использование",
  "mk.legal.terms.p4.body":
    "Не загружайте материал, на который у вас нет прав, и незаконное содержание. Аккаунт, который это делает, может быть приостановлен.",
  "mk.legal.terms.p5.title": "Контакты",
  "mk.legal.terms.p5.body": "Вопросы по условиям:",
};