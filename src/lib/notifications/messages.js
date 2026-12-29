// Customer notification copy. One key per event, English and Russian, with the customer's
// own language applied at creation time.

export const NOTIFICATION_KINDS = [
  "account_created",
  "upload_confirmed",
  "upload_failed",
  "processing_started",
  "analysis_completed",
  "review_required",
  "revision_received",
  "revision_completed",
  "render_completed",
  "delivery_available",
  "processing_failed",
  "credit_refund",
  "order_status",
];

const COPY = {
  en: {
    account_created: { title: "Welcome to Samara Studio", body: "Your account is ready. Upload footage and we will prepare the first cut." },
    upload_confirmed: { title: "Footage uploaded", body: "{file} is uploaded and ready for editing." },
    upload_failed: { title: "Upload failed", body: "We could not finish uploading {file}. Try again from the project." },
    processing_started: { title: "Editing started", body: "The local processing machine picked up {project}." },
    analysis_completed: { title: "Analysis finished", body: "We finished analysing the footage in {project}." },
    review_required: { title: "Your edit is ready to review", body: "A new cut of {project} is waiting for your review." },
    revision_received: { title: "Revision received", body: "We received your revision request for {project}." },
    revision_completed: { title: "Revision applied", body: "A new proposal version for {project} is ready to review." },
    render_completed: { title: "Render finished", body: "The final video for {project} has been rendered." },
    delivery_available: { title: "Your video is ready", body: "{project} is ready to download." },
    processing_failed: { title: "Processing failed", body: "Processing {project} failed. Your credits were released." },
    credit_refund: { title: "Credits returned", body: "{credits} credits were returned to your balance." },
    order_status: { title: "Order updated", body: "Order {order} is now {status}." },
  },
  ru: {
    account_created: { title: "Добро пожаловать в Samara Studio", body: "Аккаунт готов. Загрузите видео, и мы подготовим первый монтаж." },
    upload_confirmed: { title: "Видео загружено", body: "Файл {file} загружен и готов к монтажу." },
    upload_failed: { title: "Загрузка не удалась", body: "Не удалось завершить загрузку файла {file}. Повторите попытку в проекте." },
    processing_started: { title: "Монтаж начат", body: "Локальная машина взяла в работу проект {project}." },
    analysis_completed: { title: "Анализ завершён", body: "Мы закончили анализ материала в проекте {project}." },
    review_required: { title: "Монтаж готов к проверке", body: "Новая версия монтажа проекта {project} ждёт вашей проверки." },
    revision_received: { title: "Правка получена", body: "Мы получили ваш запрос на правку проекта {project}." },
    revision_completed: { title: "Правка применена", body: "Новая версия предложения для проекта {project} готова к проверке." },
    render_completed: { title: "Рендер завершён", body: "Финальное видео проекта {project} отрендерено." },
    delivery_available: { title: "Видео готово", body: "Проект {project} готов к скачиванию." },
    processing_failed: { title: "Ошибка обработки", body: "Обработка проекта {project} не удалась. Кредиты возвращены." },
    credit_refund: { title: "Кредиты возвращены", body: "На баланс возвращено кредитов: {credits}." },
    order_status: { title: "Статус заказа обновлён", body: "Заказ {order} теперь в статусе {status}." },
  },
};

function fill(template, vars) {
  return String(template).replace(/\{(\w+)\}/g, (match, name) =>
    vars[name] === undefined || vars[name] === null ? match : String(vars[name]),
  );
}

export function notificationMessage(kind, lang = "en", vars = {}) {
  const table = COPY[lang] ?? COPY.en;
  const entry = table[kind] ?? COPY.en[kind] ?? { title: kind, body: "" };
  return { title: fill(entry.title, vars), body: fill(entry.body, vars) };
}

/** One notification per event reference: the same event can never notify twice. */
export function dedupeKey(kind, refId) {
  return `${kind}:${refId || "none"}`;
}