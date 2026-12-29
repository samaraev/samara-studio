// Engine credential copy, kept out of the central dictionary so that file stays editable.
// Both language blocks are spread into `dictionary` in src/lib/i18n/dictionary.js.

export const engineCredentialsEn = {
  "nav.engineCredentials": "Credentials",
  "engineCred.title": "Engine credentials",
  "engineCred.subtitle":
    "The machine credential the local engine uses to report telemetry. Base44 stores it write-only, so it can be shown once and never read back.",
  "engineCred.adminOnly": "Engine credentials are available to the workspace administrator only.",
  "engineCred.statusTitle": "Credential status",
  "engineCred.state.not_configured": "Not configured",
  "engineCred.state.pending": "Awaiting activation",
  "engineCred.state.active": "Active",
  "engineCred.state.rotation_pending": "Rotation pending",
  "engineCred.state.revocation_pending": "Revocation pending",
  "engineCred.state.revoked": "Revoked",
  "engineCred.state.configuration_mismatch": "Configuration mismatch",
  "engineCred.configured": "ENGINE_TOKEN in Base44",
  "engineCred.configuredYes": "Configured",
  "engineCred.configuredNo": "Missing",
  "engineCred.pinned": "ENGINE_ID pinning",
  "engineCred.pinnedYes": "Pinned to one machine",
  "engineCred.pinnedNo": "Not pinned",
  "engineCred.machine": "Machine",
  "engineCred.optional": "Optional",
  "engineCred.activeCredential": "Active credential",
  "engineCred.none": "None",
  "engineCred.created": "Created",
  "engineCred.activated": "Activated",
  "engineCred.revokedAt": "Revoked",
  "engineCred.rotated": "Last rotation",
  "engineCred.rotations": "Rotations",
  "engineCred.warnMissing":
    "ENGINE_TOKEN is not set in Base44, so the engine cannot report telemetry. Generate a token, save it, then add it in Secrets.",
  "engineCred.warnRevoked":
    "A credential is revoked but ENGINE_TOKEN is still set in Base44. Clear or replace that secret, otherwise the old token still authenticates.",
  "engineCred.warnUnmanaged":
    "ENGINE_TOKEN is configured, but it is not tied to an active credential here, or the pinned machine id differs from the active one. Generate a credential, set it on both sides and activate it.",
  "engineCred.warnPending":
    "{hint} is waiting for activation. Set the same value as ENGINE_TOKEN in Base44 and on the engine, then verify it below.",
  "engineCred.warnRevokedClear":
    "Revocation is complete: no ENGINE_TOKEN is configured, so this credential cannot authenticate. Generate a new one to restore engine reporting.",
  "engineCred.generate": "Generate a new token",
  "engineCred.generateNote":
    "A 256-bit token is created on the server with the platform's secure random generator. It is shown once, never stored in the database and never written to logs.",
  "engineCred.generateAction": "Generate token",
  "engineCred.generateConfirm": "Generate a new engine token?",
  "engineCred.generateConfirmBody":
    "A token that is still waiting for activation is replaced. The credential that is working now stays valid until you activate the new one.",
  "engineCred.engineId": "Machine ID",
  "engineCred.engineIdHint": "Recorded with the credential for your own reference. Leave empty if pinning is off.",
  "engineCred.note": "Note",
  "engineCred.notePlaceholder": "Why this token exists",
  "engineCred.oneTimeTitle": "Your new engine token",
  "engineCred.oneTimeIntro": "Copy this value now and keep it with your other machine credentials.",
  "engineCred.oneTimeWarning":
    "This is the only time this value is shown. Base44 keeps it write-only, so it cannot be displayed again. If you lose it, generate a new one.",
  "engineCred.lossRecovery":
    "Lost it, refreshed or closed the tab? Nothing is broken: the credential in use keeps working. Generate a new one and activate it once both sides hold it.",
  "engineCred.copy": "Copy",
  "engineCred.copied": "Copied",
  "engineCred.copyFailed": "The clipboard is not available. Select the value above and copy it manually.",
  "engineCred.step1": "Save the value in your password manager. Treat it exactly like a password.",
  "engineCred.step2": "Base44: open Secrets, add ENGINE_TOKEN with this exact value.",
  "engineCred.step3": "Windows machine: put the same value in the engine config, then restart the engine service.",
  "engineCred.step4": "Return here, paste the token and verify it to activate the credential.",
  "engineCred.saved": "I have securely saved this token.",
  "engineCred.done": "Finish setup",
  "engineCred.doneHint": "The value is cleared from this page when you finish.",
  "engineCred.doneConfirm": "Leave this screen?",
  "engineCred.doneConfirmBody":
    "The token will be cleared from this page and cannot be shown again. Only finish once it is saved and set as ENGINE_TOKEN in Base44.",
  "engineCred.leave": "Clear and leave",
  "engineCred.stay": "Stay",
  "engineCred.verify": "Verify configuration",
  "engineCred.verifyNote":
    "Paste the token you saved. Base44 compares it with its own secret in constant time and returns only a match result, never the secret.",
  "engineCred.tokenToCheck": "Token to check",
  "engineCred.check": "Check token",
  "engineCred.activate": "Activate",
  "engineCred.resultNotConfigured":
    "ENGINE_TOKEN is not set in Base44 yet. Add it in Secrets first, then check again.",
  "engineCred.resultMismatch":
    "Base44's ENGINE_TOKEN does not match this token. The engine would be refused. Set the same value in Secrets and on the machine.",
  "engineCred.resultMatch": "Base44's ENGINE_TOKEN matches this token. The engine can authenticate.",
  "engineCred.resultMatchPending":
    "Base44's ENGINE_TOKEN matches this token. Activate it to record which credential is in use.",
  "engineCred.resultActivated":
    "Credential activated. The previous one is marked superseded and is no longer the active record.",
  "engineCred.configureFirst": "Nothing can be verified until ENGINE_TOKEN exists in Base44 Secrets.",
  "engineCred.history": "Credential history",
  "engineCred.empty": "No credentials recorded yet.",
  "engineCred.status.pending": "pending",
  "engineCred.status.active": "active",
  "engineCred.status.superseded": "superseded",
  "engineCred.status.revoked": "revoked",
  "engineCred.status.revokedPending": "revoked, secret still set",
  "engineCred.revoke": "Revoke",
  "engineCred.revokeConfirm": "Revoke this credential?",
  "engineCred.revokeBody":
    "This records the revocation. To block the engine immediately, also clear or replace ENGINE_TOKEN in Base44 Secrets, because this page cannot change secrets.",
  "engineCred.manualTitle": "Manual setup",
  "engineCred.manualBody":
    "Base44 cannot write its own secrets from app code, so setting the credential is a deliberate manual step in the dashboard.",
  "engineCred.manual1": "Create the secret",
  "engineCred.manual1Body":
    "Dashboard > Secrets > Add Secret. Name it ENGINE_TOKEN and paste the generated value. Save it before leaving this page.",
  "engineCred.manual2": "Configure the machine",
  "engineCred.manual2Body":
    "Put the same value in the engine config on the Windows machine and restart the engine service. Base44 and the engine must hold identical values.",
  "engineCred.manual3": "Pin the machine, optionally",
  "engineCred.manual3Body":
    "Add ENGINE_ID with the machine identifier to refuse reports from any other engine. The engine's engine_id must match it.",
  "engineCred.manual4": "Verify",
  "engineCred.manual4Body":
    "Paste the token above and check it. A match proves Base44 holds the value you saved. The engine endpoint answers 401 for a wrong token and 503 while the secret is missing.",
  "engineCred.manualFootnote":
    "Secrets are write-only: no page, health check or diagnostic can display ENGINE_TOKEN again. Losing it means generating a new one and repeating these steps.",
};

export const engineCredentialsRu = {
  "nav.engineCredentials": "Доступы",
  "engineCred.title": "Доступ движка",
  "engineCred.subtitle":
    "Машинный доступ, которым локальный движок отправляет телеметрию. Base44 хранит его только для записи, поэтому показать значение можно один раз.",
  "engineCred.adminOnly": "Доступ движка доступен только администратору рабочего пространства.",
  "engineCred.statusTitle": "Состояние доступа",
  "engineCred.state.not_configured": "Не настроено",
  "engineCred.state.pending": "Ждёт активации",
  "engineCred.state.active": "Активен",
  "engineCred.state.rotation_pending": "Идёт замена",
  "engineCred.state.revocation_pending": "Отзыв не завершён",
  "engineCred.state.revoked": "Отозван",
  "engineCred.state.configuration_mismatch": "Несоответствие настройки",
  "engineCred.configured": "ENGINE_TOKEN в Base44",
  "engineCred.configuredYes": "Настроен",
  "engineCred.configuredNo": "Отсутствует",
  "engineCred.pinned": "Привязка ENGINE_ID",
  "engineCred.pinnedYes": "Привязан к машине",
  "engineCred.pinnedNo": "Без привязки",
  "engineCred.machine": "Машина",
  "engineCred.optional": "Необязательно",
  "engineCred.activeCredential": "Активный доступ",
  "engineCred.none": "Нет",
  "engineCred.created": "Создан",
  "engineCred.activated": "Активирован",
  "engineCred.revokedAt": "Отозван",
  "engineCred.rotated": "Последняя замена",
  "engineCred.rotations": "Замен",
  "engineCred.warnMissing":
    "ENGINE_TOKEN не задан в Base44, поэтому движок не может отправлять телеметрию. Создайте токен, сохраните его и добавьте в секреты.",
  "engineCred.warnRevoked":
    "Доступ отозван, но ENGINE_TOKEN всё ещё задан в Base44. Удалите или замените секрет, иначе старый токен продолжит работать.",
  "engineCred.warnUnmanaged":
    "ENGINE_TOKEN задан, но не связан с активным доступом, либо привязанный ID машины отличается от активного. Создайте доступ, задайте его с обеих сторон и активируйте.",
  "engineCred.warnPending":
    "{hint} ждёт активации. Задайте это же значение как ENGINE_TOKEN в Base44 и на движке, затем проверьте его ниже.",
  "engineCred.warnRevokedClear":
    "Отзыв завершён: ENGINE_TOKEN не задан, поэтому этот доступ не может авторизоваться. Создайте новый, чтобы вернуть отчёты движка.",
  "engineCred.generate": "Создать новый токен",
  "engineCred.generateNote":
    "Токен на 256 бит создаётся на сервере криптостойким генератором платформы. Он показывается один раз, не сохраняется в базе и не попадает в журналы.",
  "engineCred.generateAction": "Создать токен",
  "engineCred.generateConfirm": "Создать новый токен движка?",
  "engineCred.generateConfirmBody":
    "Токен, который ещё ждёт активации, будет заменён. Действующий доступ остаётся рабочим, пока вы не активируете новый.",
  "engineCred.engineId": "ID машины",
  "engineCred.engineIdHint":
    "Записывается вместе с доступом для справки. Оставьте пустым, если привязка не нужна.",
  "engineCred.note": "Заметка",
  "engineCred.notePlaceholder": "Зачем этот токен",
  "engineCred.oneTimeTitle": "Ваш новый токен движка",
  "engineCred.oneTimeIntro":
    "Скопируйте значение сейчас и сохраните вместе с остальными машинными доступами.",
  "engineCred.oneTimeWarning":
    "Это единственный раз, когда значение показывается. Base44 хранит его только для записи и не может показать снова. Если потеряете, создайте новый.",
  "engineCred.lossRecovery":
    "Потеряли, обновили страницу или закрыли вкладку? Ничего не сломано: действующий доступ продолжает работать. Создайте новый и активируйте его, когда значение будет задано с обеих сторон.",
  "engineCred.copy": "Копировать",
  "engineCred.copied": "Скопировано",
  "engineCred.copyFailed": "Буфер обмена недоступен. Выделите значение выше и скопируйте вручную.",
  "engineCred.step1": "Сохраните значение в менеджере паролей. Относитесь к нему как к паролю.",
  "engineCred.step2": "Base44: откройте «Секреты», добавьте ENGINE_TOKEN с этим значением.",
  "engineCred.step3": "Windows-машина: впишите то же значение в конфигурацию движка и перезапустите службу.",
  "engineCred.step4": "Вернитесь сюда, вставьте токен и проверьте его, чтобы активировать доступ.",
  "engineCred.saved": "Я надёжно сохранил этот токен.",
  "engineCred.done": "Завершить настройку",
  "engineCred.doneHint": "После завершения значение очищается с этой страницы.",
  "engineCred.doneConfirm": "Покинуть экран?",
  "engineCred.doneConfirmBody":
    "Токен будет очищен с этой страницы и больше не появится. Завершайте, только если он сохранён и задан как ENGINE_TOKEN в Base44.",
  "engineCred.leave": "Очистить и выйти",
  "engineCred.stay": "Остаться",
  "engineCred.verify": "Проверить настройку",
  "engineCred.verifyNote":
    "Вставьте сохранённый токен. Base44 сравнит его со своим секретом за постоянное время и вернёт только результат сравнения, без значения.",
  "engineCred.tokenToCheck": "Токен для проверки",
  "engineCred.check": "Проверить токен",
  "engineCred.activate": "Активировать",
  "engineCred.resultNotConfigured":
    "ENGINE_TOKEN ещё не задан в Base44. Сначала добавьте его в секреты, затем проверьте снова.",
  "engineCred.resultMismatch":
    "ENGINE_TOKEN в Base44 не совпадает с этим токеном. Движок получил бы отказ. Задайте одно и то же значение в секретах и на машине.",
  "engineCred.resultMatch": "ENGINE_TOKEN в Base44 совпадает с этим токеном. Движок сможет авторизоваться.",
  "engineCred.resultMatchPending":
    "ENGINE_TOKEN в Base44 совпадает с этим токеном. Активируйте его, чтобы записать, какой доступ используется.",
  "engineCred.resultActivated":
    "Доступ активирован. Предыдущий помечен как заменённый и больше не является активным.",
  "engineCred.configureFirst": "Проверка невозможна, пока ENGINE_TOKEN не задан в секретах Base44.",
  "engineCred.history": "История доступов",
  "engineCred.empty": "Доступы ещё не создавались.",
  "engineCred.status.pending": "ожидает",
  "engineCred.status.active": "активен",
  "engineCred.status.superseded": "заменён",
  "engineCred.status.revoked": "отозван",
  "engineCred.status.revokedPending": "отозван, секрет ещё задан",
  "engineCred.revoke": "Отозвать",
  "engineCred.revokeConfirm": "Отозвать этот доступ?",
  "engineCred.revokeBody":
    "Отзыв только записывается. Чтобы движок сразу перестал работать, удалите или замените ENGINE_TOKEN в секретах Base44: эта страница не может менять секреты.",
  "engineCred.manualTitle": "Ручная настройка",
  "engineCred.manualBody":
    "Base44 не может записывать свои секреты из кода приложения, поэтому значение задаётся вручную в панели управления.",
  "engineCred.manual1": "Создайте секрет",
  "engineCred.manual1Body":
    "Панель > «Секреты» > «Добавить секрет». Имя ENGINE_TOKEN, значение — созданный токен. Сохраните до ухода с этой страницы.",
  "engineCred.manual2": "Настройте машину",
  "engineCred.manual2Body":
    "Впишите то же значение в конфигурацию движка на Windows-машине и перезапустите службу. Значения в Base44 и на движке должны совпадать.",
  "engineCred.manual3": "Привязка машины, по желанию",
  "engineCred.manual3Body":
    "Добавьте ENGINE_ID с идентификатором машины, чтобы отклонять отчёты любого другого движка. engine_id в отчёте должен совпадать.",
  "engineCred.manual4": "Проверьте",
  "engineCred.manual4Body":
    "Вставьте токен выше и проверьте. Совпадение подтверждает, что Base44 хранит сохранённое вами значение. Неверный токен даёт 401, отсутствующий секрет — 503.",
  "engineCred.manualFootnote":
    "Секреты доступны только для записи: ни одна страница, проверка или диагностика не покажет ENGINE_TOKEN снова. При потере создайте новый и повторите шаги.",
};