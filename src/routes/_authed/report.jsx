import { createFileRoute } from "@tanstack/react-router";
import { requireOperatorRoute } from "@/lib/adminGuard";
import AppShell from "@/components/shell/AppShell";
import { useI18n } from "@/lib/i18n";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/_authed/report")({
  beforeLoad: requireOperatorRoute,
  head: () => ({ meta: [{ title: "Build report — Samara Studio" }] }),
  component: ReportPage,
});

const CONTENT = {
  en: {
    sections: [
      {
        title: "1. FreeCut source inspection",
        items: [
          "Archive: freecut-main, 3,126 entries; 1,975 .ts and 608 .tsx files under src/.",
          "Stack: React 19 + Vite, Tailwind v4, Zustand stores, TypeScript. Project model in src/types (project, timeline, transition, text, keyframe, transform, audio, masks, effects).",
          "Local-first storage in src/infrastructure/storage/workspace-fs (File System Access API + OPFS); projects are plain files in a chosen folder.",
          "Playback runtime in src/runtime (custom Clock, composition runtime, WebGPU compositor). Effects, masks and transitions live in src/infrastructure/gpu-*.",
          "A headless/ folder ships Node + Chrome render, edit and layout scripts, relevant to the worker's render path.",
          "i18n ships de/en/es/fr/ja/ko/pt-BR/tr/zh — no Russian locale, so RU strings were authored for Samara.",
        ],
      },
      {
        title: "2. Licence",
        items: [
          "MIT, Copyright (c) 2025 FreeCut. The full licence text is vendored at src/freecut/LICENSE.",
          "Vendored files keep their upstream path and licence header; every change is recorded in src/freecut/MODIFICATIONS.md.",
          "Added dependencies stay within permissive licences (React, Radix, Zod, lucide) — no copyleft introduced.",
        ],
      },
      {
        title: "3. Reused from FreeCut",
        items: [
          "ProjectTimeline / Project / Transition / text-style schema — the editor stores exactly this shape.",
          "src/shared/timeline/defaults.ts (DEFAULT_FPS, DEFAULT_TRACK_HEIGHT).",
          "src/features/timeline/utils/audio-fade.ts — fade handle geometry.",
          "src/features/timeline/utils/audio-volume.ts — dB clamping and waveform scaling.",
          "Text style preset ids (clean-title, lower-third, speaker-card, …) and the caption item convention (type text + textRole caption).",
        ],
      },
      {
        title: "4. Modified / replaced",
        items: [
          "File System Access + OPFS workspace replaced by a cloud storage adapter; the editor never reads a local path.",
          "FreeCut's local AI (Parakeet, Whisper, Kokoro, MusicGen) disabled — the Windows worker is the single AI system.",
          "Upstream React component tree not mounted: it needs Tailwind v4 (this app runs v3.4 with a config theme), vite-plus, mediabunny, react-virtual and ~2,900 modules, plus its OPFS / File System Access storage and WebGPU compositor. Full audit and recommended path: docs/freecut-integration-audit.md.",
        ],
      },
      {
        title: "5. Created in Samara",
        items: [
          "Editor shell, timeline, preview, inspector and captions UI over FreeCut's schema.",
          "Conversion layer Samara EDL ⇄ FreeCut Project with unknown-metadata preservation and an unsupported report.",
          "Projects, media, versions, job queue, worker API and the labelled test worker.",
          "Central EN/RU translation system covering dashboard and editor.",
        ],
      },
      {
        title: "6. Conversion mapping",
        items: [
          "Clips: start → from, duration → durationInFrames, sourceIn/Out → sourceStart/End, track → trackId, order preserved by frame position.",
          "Audio alignment, fades (audioFadeIn/Out), volume in dB, speed and crop survive a full round trip.",
          "Captions become FreeCut text items with textRole caption plus captionSource; timing is frame-accurate.",
          "Transitions use FreeCut's cut-centred model (leftClipId, rightClipId, durationInFrames, alignment).",
          "Unknown clip/text keys are stored under samaraUnknown and restored; anything unrepresentable is listed, never dropped silently.",
        ],
      },
      {
        title: "7. Storage",
        items: [
          "Uploads go to private storage; the browser only ever receives short-lived signed URLs (15 min) and never a credential or permanent bucket URL.",
          "S3/R2 adapter is scaffolded behind the same interface; it stays inactive until bucket secrets exist server-side, so uploads use the baseline adapter for now.",
          "Cloud project is authoritative: autosave writes the timeline, and checkpoints create recoverable versions.",
        ],
      },
      {
        title: "8. Worker contract",
        items: [
          "Outbound-only: the Windows worker POSTs to /api/public-routes/worker with a bearer token from the WORKER_TOKEN secret. No inbound connection to the machine.",
          "Actions: poll, claim, progress, complete, cleanup, fail. States: queued, downloading, analysing, rendering, uploading, cleaning, completed, failed.",
          "A new heavy job is refused while a job is active or until the previous job records cleaned_at.",
          "Claim returns the job with media signed for one hour, so the worker needs no bucket credentials.",
          "Leases: a claim older than 15 minutes is reaped on the next poll, requeued while attempts remain, then failed visibly instead of blocking the queue.",
          "A failed job retries up to 3 attempts unless the worker explicitly asks not to retry.",
        ],
      },
      {
        title: "9. Working now",
        items: [
          "Create projects (AI or manual), upload footage with metadata and waveform extraction, delete media and projects.",
          "Open /editor/:projectId, drag clips, trim both edges, split at the playhead, ripple delete, move between tracks, zoom, undo/redo, track lock/hide/mute.",
          "Text overlays and captions with presets, font size, colour, alignment and position; SRT import.",
          "Autosave with checkpoints, version restore, aspect ratio switch, render submission, job states, Russian and English across both surfaces.",
          "Local AI edit: the job is queued and runs only on the owner's Windows machine — local Whisper transcription, the local Rust analysis, the locally hosted model for the cut, local FFmpeg for the render. The backend converts the returned EDL into the FreeCut timeline. No cloud AI provider exists in the code path.",
          "Browser analysis on upload: metadata, waveform, silence ranges and scene cuts stored with each asset, with a Cut at detected scenes action in the editor.",
          "Multiple video and audio tracks, trimming, splitting, dragging, captions, volume, fades and crossfades are all real edits on the timeline data.",
        ],
      },
      {
        title: "10. Pending",
        items: [
          "Vendoring upstream's component tree and WebGPU compositor (needs the upstream toolchain, planned for the standalone Next.js move).",
          "Real FFmpeg rendering on the worker, and WebCodecs browser export.",
          "Visual analysis quality depends on the local Rust engine; the browser never performs AI analysis and the cloud never sees a frame.",
          "Keyframe, effect, mask and EQ editing: preserved in the project data, not editable yet.",
          "S3/R2 credentials, so production uploads can switch off the baseline adapter.",
        ],
      },
      {
        title: "11. How to test",
        items: [
          "New project → AI edit → upload footage → write a brief → Start AI edit: the job queues and waits for the Windows machine, which claims it and writes the timeline.",
          "As operator, open Processing to see the machine, its local model, GPU, queue and log; pause claims, requeue failures and inspect the log there.",
          "Open Edit timeline: drag, trim, split, add a caption, change the aspect ratio. Wait for 'Saved', reload, and confirm the timeline survives.",
          "Press Render final video → the job queues → the Windows worker renders it locally and uploads the file, and the project shows it with its processing provenance.",
          "Switch the language to RU in the header; the dashboard and the editor both change immediately and stay Russian after reload.",
        ],
      },
    ],
  },
  ru: {
    sections: [
      {
        title: "1. Изучение исходников FreeCut",
        items: [
          "Архив freecut-main: 3 126 записей; 1 975 файлов .ts и 608 .tsx в src/.",
          "Стек: React 19 + Vite, Tailwind v4, Zustand, TypeScript. Модель проекта в src/types (project, timeline, transition, text, keyframe, transform, audio, masks, effects).",
          "Локальное хранилище в src/infrastructure/storage/workspace-fs (File System Access API + OPFS): проекты — обычные файлы в выбранной папке.",
          "Движок воспроизведения в src/runtime (собственный Clock, compositing, WebGPU). Эффекты, маски и переходы в src/infrastructure/gpu-*.",
          "Папка headless/ содержит Node + Chrome скрипты рендера, монтажа и раскладки — важно для пути рендера на воркере.",
          "В i18n есть de/en/es/fr/ja/ko/pt-BR/tr/zh, но нет русского — русские строки написаны для Samara.",
        ],
      },
      {
        title: "2. Лицензия",
        items: [
          "MIT, Copyright (c) 2025 FreeCut. Полный текст лицензии — в src/freecut/LICENSE.",
          "Взятые файлы сохраняют исходный путь и заголовок лицензии; все изменения зафиксированы в src/freecut/MODIFICATIONS.md.",
          "Добавленные зависимости — с разрешительными лицензиями (React, Radix, Zod, lucide), копилефт не внесён.",
        ],
      },
      {
        title: "3. Взято из FreeCut",
        items: [
          "Схема ProjectTimeline / Project / Transition / текстовых стилей — редактор хранит данные именно в этой форме.",
          "src/shared/timeline/defaults.ts (DEFAULT_FPS, DEFAULT_TRACK_HEIGHT).",
          "src/features/timeline/utils/audio-fade.ts — геометрия ручек затухания.",
          "src/features/timeline/utils/audio-volume.ts — ограничение дБ и масштаб волновой формы.",
          "Идентификаторы текстовых пресетов и соглашение о субтитрах (тип text + textRole caption).",
        ],
      },
      {
        title: "4. Изменено и заменено",
        items: [
          "File System Access и OPFS заменены облачным адаптером хранения: редактор не обращается к локальным путям.",
          "Локальный ИИ FreeCut (Parakeet, Whisper, Kokoro, MusicGen) отключён — единственная ИИ-система это Windows-воркер.",
          "Дерево React-компонентов upstream не подключено: нужны Tailwind v4 (здесь v3.4 с темой в конфиге), vite-plus, mediabunny, react-virtual и около 2 900 модулей, плюс хранилище OPFS / File System Access и WebGPU-композитор. Полный аудит и рекомендуемый путь: docs/freecut-integration-audit.md.",
        ],
      },
      {
        title: "5. Создано в Samara",
        items: [
          "Оболочка редактора, таймлайн, превью, инспектор и панель субтитров поверх схемы FreeCut.",
          "Слой конвертации Samara EDL ⇄ FreeCut Project с сохранением неизвестных данных и отчётом о неподдерживаемом.",
          "Проекты, медиа, версии, очередь задач, API воркера и помеченный тестовый воркер.",
          "Центральная система переводов EN/RU, покрывающая дашборд и редактор.",
        ],
      },
      {
        title: "6. Сопоставление форматов",
        items: [
          "Клипы: start → from, duration → durationInFrames, sourceIn/Out → sourceStart/End, дорожка → trackId, порядок сохраняется по позиции кадра.",
          "Выравнивание звука, затухания, громкость в дБ, скорость и обрезка проходят полный цикл без потерь.",
          "Субтитры становятся текстовыми элементами FreeCut с textRole caption и captionSource; тайминг точен до кадра.",
          "Переходы используют модель FreeCut с центром на склейке (leftClipId, rightClipId, durationInFrames, alignment).",
          "Неизвестные поля клипов и текста сохраняются в samaraUnknown и восстанавливаются; непредставимое перечисляется, а не теряется.",
        ],
      },
      {
        title: "7. Хранилище",
        items: [
          "Загрузки идут в приватное хранилище; браузер получает только короткоживущие подписанные ссылки (15 минут) и никогда — ключи или постоянные URL бакета.",
          "Адаптер S3/R2 подготовлен за тем же интерфейсом; он неактивен, пока на сервере нет секретов бакета, поэтому загрузки пока используют базовый адаптер.",
          "Облачный проект — источник истины: автосохранение пишет таймлайн, контрольные точки создают восстанавливаемые версии.",
        ],
      },
      {
        title: "8. Контракт воркера",
        items: [
          "Только исходящие запросы: воркер обращается к /api/public-routes/worker с токеном из секрета WORKER_TOKEN. Входящие подключения к машине не нужны.",
          "Действия: poll, claim, progress, complete, cleanup, fail. Состояния: queued, downloading, analysing, rendering, uploading, cleaning, completed, failed.",
          "Новая тяжёлая задача не принимается, пока есть активная или пока у предыдущей не отмечено cleaned_at.",
          "Claim возвращает задачу с медиа, подписанными на час: воркеру не нужны ключи бакета.",
          "Аренда: захват старше 15 минут снимается при следующем опросе, задача возвращается в очередь, пока есть попытки, иначе помечается как ошибка — очередь не блокируется.",
          "Неудачная задача повторяется до 3 попыток, если воркер явно не отказался от повтора.",
        ],
      },
      {
        title: "9. Что уже работает",
        items: [
          "Создание проектов (ИИ или вручную), загрузка материала с извлечением метаданных и волновой формы, удаление медиа и проектов.",
          "Редактор /editor/:projectId: перетаскивание клипов, обрезка с двух сторон, разрезание по курсору, удаление со сдвигом, перенос между дорожками, масштаб, отмена и повтор, блокировка и скрытие дорожек.",
          "Текстовые оверлеи и субтитры с пресетами, размером, цветом, выравниванием и позицией; импорт SRT.",
          "Автосохранение с контрольными точками, восстановление версий, смена формата, постановка рендера, состояния задач, русский и английский на обоих экранах.",
          "Локальный ИИ-монтаж: задание ставится в очередь и выполняется только на вашей машине с Windows — расшифровка локальным Whisper, анализ локальным Rust-движком, план монтажа локальной моделью, рендер локальным FFmpeg. Бэкенд превращает полученный EDL в таймлайн FreeCut. Облачного ИИ-провайдера в коде нет.",
          "Анализ в браузере при загрузке: метаданные, волновая форма, участки тишины и границы сцен сохраняются у файла; в редакторе есть действие «Нарезать по найденным сценам».",
          "Несколько видео- и аудиодорожек, обрезка, разрезание, перетаскивание, субтитры, громкость, затухания и переходы — это реальные правки данных таймлайна.",
        ],
      },
      {
        title: "10. В работе",
        items: [
          "Перенос дерева компонентов upstream и WebGPU-композитора (нужен инструментарий upstream, планируется при переходе на отдельный Next.js).",
          "Реальный рендер FFmpeg на воркере и экспорт через WebCodecs в браузере.",
          "Качество визуального анализа зависит от локального Rust-движка; браузер никогда не выполняет ИИ-анализ, а облако не видит ни одного кадра.",
          "Кейфреймы, эффекты, маски и эквалайзер: сохраняются в данных проекта, но пока не редактируются.",
          "Секреты S3/R2, чтобы отключить базовый адаптер загрузки.",
        ],
      },
      {
        title: "11. Как проверить",
        items: [
          "Новый проект → «ИИ-монтаж» → загрузите материал → опишите пожелание → «Запустить ИИ-монтаж»: задание встаёт в очередь и ждёт вашу машину с Windows, которая его заберёт и создаст таймлайн.",
          "Как оператор откройте «Обработка»: там видно машину, локальную модель, GPU, очередь и журнал; там же можно приостановить приём, повторить сбойные задания и посмотреть лог.",
          "Откройте «Редактировать таймлайн»: перетащите клип, обрежьте, разрежьте, добавьте субтитр, смените формат. Дождитесь «Сохранено», перезагрузите страницу и убедитесь, что таймлайн сохранился.",
          "Нажмите «Рендер финального видео» → задача в очереди → Windows-воркер рендерит её локально и загружает файл, а в проекте появляется результат с данными об обработке.",
          "Переключите язык на RU в шапке: дашборд и редактор меняются сразу и остаются на русском после перезагрузки.",
        ],
      },
    ],
  },
};

function ReportPage() {
  const { t, lang } = useI18n();
  const content = CONTENT[lang] ?? CONTENT.en;

  return (
    <AppShell active="/report">
      <div className="rise max-w-3xl">
        <h1 className="text-[22px] font-semibold tracking-[-0.01em]">{t("report.title")}</h1>
        <p className="mt-1 text-[12.5px] leading-relaxed text-muted-foreground">{t("report.subtitle")}</p>

        <div className="mt-6 flex flex-wrap gap-1.5">
          {[
            [t("report.working"), "bg-emerald-400/10 text-emerald-300"],
            [t("report.simulated"), "bg-primary/10 text-primary"],
            [t("report.pending"), "bg-white/5 text-white/60"],
          ].map(([label, classes]) => (
            <span key={label} className={cn("rounded-full px-2 py-0.5 text-[10.5px]", classes)}>
              {label}
            </span>
          ))}
        </div>

        <div className="mt-7 space-y-7">
          {content.sections.map((section) => (
            <section key={section.title}>
              <h2 className="text-[12px] font-semibold uppercase tracking-[0.14em] text-muted-foreground">
                {section.title}
              </h2>
              <ul className="mt-2 space-y-1.5 border-l hairline pl-3">
                {section.items.map((item, index) => (
                  <li key={index} className="text-[12px] leading-relaxed text-foreground/80">
                    {item}
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </div>
      </div>
    </AppShell>
  );
}