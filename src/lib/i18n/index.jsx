import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { base44 } from "@/api/base44Client";
import { LANGUAGES, translate } from "./dictionary";

// The one language store for the whole app (dashboard and editor).
// Persisted per user on the User record, with localStorage as the immediate cache so
// the first paint after a reload already uses the chosen language.

const STORAGE_KEY = "samara.lang";
const LanguageContext = createContext(null);

function readCachedLanguage() {
  try {
    const value = window.localStorage.getItem(STORAGE_KEY);
    return value === "ru" || value === "en" ? value : null;
  } catch {
    return null;
  }
}

export function LanguageProvider({ children }) {
  const [lang, setLangState] = useState("en");
  const [ready, setReady] = useState(false);

  useEffect(() => {
    let cancelled = false;
    const cached = readCachedLanguage();
    if (cached) setLangState(cached);
    base44.auth
      .me()
      .then((user) => {
        if (cancelled) return;
        const stored = user?.language;
        if (stored === "ru" || stored === "en") {
          setLangState(stored);
          try {
            window.localStorage.setItem(STORAGE_KEY, stored);
          } catch {
            /* storage unavailable */
          }
        }
        setReady(true);
      })
      .catch(() => {
        if (!cancelled) setReady(true);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const setLang = useCallback(async (next) => {
    if (!LANGUAGES.some((l) => l.code === next)) return;
    setLangState(next);
    try {
      window.localStorage.setItem(STORAGE_KEY, next);
    } catch {
      /* storage unavailable */
    }
    try {
      await base44.auth.updateMe({ language: next });
    } catch {
      /* the cached choice still applies next session on this device */
    }
  }, []);

  const value = useMemo(() => {
    const t = (key, vars) => translate(lang, key, vars);
    return {
      lang,
      setLang,
      t,
      ready,
      languages: LANGUAGES,
      formatTimecode: (frames, fps) => formatTimecode(frames, fps),
    };
  }, [lang, setLang, ready]);

  return <LanguageContext.Provider value={value}>{children}</LanguageContext.Provider>;
}

export function useI18n() {
  const context = useContext(LanguageContext);
  if (!context) throw new Error("useI18n must be used inside LanguageProvider");
  return context;
}

export function formatTimecode(frames, fps = 30) {
  const safeFps = fps || 30;
  const total = Math.max(0, Math.round(frames || 0));
  const totalSeconds = Math.floor(total / safeFps);
  const ff = total % safeFps;
  const ss = totalSeconds % 60;
  const mm = Math.floor(totalSeconds / 60) % 60;
  const hh = Math.floor(totalSeconds / 3600);
  const pad = (n) => String(n).padStart(2, "0");
  return hh > 0 ? `${pad(hh)}:${pad(mm)}:${pad(ss)}:${pad(ff)}` : `${pad(mm)}:${pad(ss)}:${pad(ff)}`;
}

export function formatDuration(seconds, lang = "en") {
  const total = Math.max(0, Math.round(seconds || 0));
  const m = Math.floor(total / 60);
  const s = total % 60;
  return `${m}:${String(s).padStart(2, "0")}`;
}