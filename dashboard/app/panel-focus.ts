"use client";

import { useEffect, useState } from "react";

const storageKey = "personal-ai-panel-focus-until";
function recordFocus(event: "started" | "ended", until: number) {
  void fetch("/api/notifications", { method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ action: "focus", event, until }), keepalive: true }).catch(() => {});
}
export function usePanelFocus(minutes = 120) {
  const [until, setUntil] = useState(0);
  const [now, setNow] = useState(0);
  useEffect(() => {
    const sync = () => {
      const current = Date.now();
      setNow(current);
      try {
        const stored = Number(localStorage.getItem(storageKey) || 0);
        setUntil(stored > current ? stored : 0);
        if (stored && stored <= current) { recordFocus("ended", stored); localStorage.removeItem(storageKey); }
      } catch { /* The current session still works without storage. */ }
    };
    sync();
    const timer = setInterval(sync, 15000);
    window.addEventListener("storage", sync);
    return () => { clearInterval(timer); window.removeEventListener("storage", sync); };
  }, []);
  const active = until > now && now > 0;
  function toggle() {
    const current = Date.now();
    const next = until > current ? 0 : current + minutes * 60 * 1000;
    if (next) recordFocus("started", next);
    else if (until) recordFocus("ended", until);
    setNow(current); setUntil(next);
    try { if (next) localStorage.setItem(storageKey, String(next)); else localStorage.removeItem(storageKey); } catch { /* Session only. */ }
  }
  return { active, until, toggle, minutes, ready: now > 0 };
}
