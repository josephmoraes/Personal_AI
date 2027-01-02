import type { ReactNode } from "react";

const paths = {
  home: <><path d="m3 10 9-7 9 7"/><path d="M5 9v11h14V9M9 20v-7h6v7"/></>,
  assistant: <><path d="M4 13v-2a8 8 0 0 1 16 0v2"/><path d="M4 12h3v6H5a2 2 0 0 1-2-2v-2a2 2 0 0 1 1-2Zm16 0h-3v6h2a2 2 0 0 0 2-2v-2a2 2 0 0 0-1-2Z"/><path d="M17 18c0 2-2 3-5 3"/></>,
  notes: <><path d="M6 3h8l5 5v13H6z"/><path d="M14 3v6h5M9 13h7M9 17h7"/></>,
  clock: <><circle cx="12" cy="13" r="8"/><path d="M12 8v5l3 2M4 5l3-2M17 3l3 2M6 20l-2 2M18 20l2 2"/></>,
  wallet: <><rect x="3" y="5" width="18" height="15" rx="3"/><path d="M3 10h18M16 15h2"/></>,
  content: <><rect x="3" y="4" width="18" height="16" rx="3"/><path d="m7 15 3-4 3 3 2-2 3 4M8 8h.01"/></>,
  settings: <><path d="m9 3 1 2h4l1-2 3 2-1 2 2 3 2 1v3l-2 1-2 3 1 2-3 2-1-2h-4l-1 2-3-2 1-2-2-3-2-1v-3l2-1 2-3-1-2z"/><circle cx="12" cy="12" r="3"/></>,
  sparkle: <><path d="m12 3 1.8 5.7L19 11l-5.2 2.2L12 19l-2-5.8L5 11l5-2.3zM19 2l.8 2.2L22 5l-2.2.8L19 8l-.8-2.2L16 5l2.2-.8z"/></>,
  bell: <><path d="M18 9a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9ZM10 21h4"/></>,
  plus: <path d="M12 5v14M5 12h14"/>,
  check: <path d="m5 12 5 5L19 7"/>,
  close: <path d="m6 6 12 12M18 6 6 18"/>,
  calendar: <><rect x="3" y="5" width="18" height="16" rx="3"/><path d="M7 3v4M17 3v4M3 10h18"/></>,
  chevron: <path d="m9 18 6-6-6-6"/>,
  edit: <><path d="m4 20 4-.8L20 7l-3-3L5 16z"/><path d="m14 7 3 3"/></>,
} satisfies Record<string, ReactNode>;

export type DashboardIconName = keyof typeof paths;
export function DashboardIcon({ name, size = 20 }: { name: DashboardIconName; size?: number }) {
  return <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.65" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{paths[name]}</svg>;
}

export const pageIcon: Record<string, DashboardIconName> = {
  Hoje: "home", Assistente: "assistant", Notas: "notes", Alarmes: "clock", Financeiro: "wallet", Conteúdo: "content", Sistema: "settings",
};
