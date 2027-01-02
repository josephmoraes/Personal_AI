export const MOBILE_PERMISSION_CATALOG = [
  { id: "assistant.chat", label: "Conversar com a IA", description: "Chat por texto e voz" },
  { id: "tasks.manage", label: "Tarefas próprias", description: "Criar e acompanhar as próprias tarefas" },
  { id: "automations.manage", label: "Alarmes próprios", description: "Criar e controlar os próprios alarmes" },
  { id: "ai.view", label: "Visualizar providers", description: "Ver modelos, latência e disponibilidade" },
  { id: "ai.control", label: "Configurar providers", description: "Testar e alterar prioridade das IAs" },
  { id: "memory.view", label: "Visualizar memória global", description: "Ver dados persistentes do assistente" },
  { id: "memory.control", label: "Editar memória global", description: "Alterar ou apagar memórias" },
  { id: "reports.view", label: "Visualizar relatórios", description: "Ver métricas gerais de uso" },
  { id: "logs.view", label: "Visualizar logs", description: "Ver registros técnicos e erros" },
  { id: "settings.control", label: "Alterar configurações", description: "Modificar comportamento global do sistema" },
  { id: "users.manage", label: "Gerenciar usuários", description: "Criar convites, permissões e revogar acessos" },
] as const;

export type MobilePermission = typeof MOBILE_PERMISSION_CATALOG[number]["id"];
export const MEMBER_DEFAULT_PERMISSIONS: MobilePermission[] = ["assistant.chat", "tasks.manage", "automations.manage"];

export function permissionSet(raw: string, role?: string) {
  if (role === "owner" || raw.trim() === "*") return new Set<string>(["*"]);
  return new Set(raw.split(",").map(value => value.trim()).filter(Boolean));
}

export function hasPermission(values: Set<string>, permission: MobilePermission) {
  return values.has("*") || values.has(permission);
}

export function normalizePermissions(value: unknown) {
  const allowed = new Set(MOBILE_PERMISSION_CATALOG.map(item => item.id));
  const supplied = Array.isArray(value) ? value.map(String) : [];
  return [...new Set(supplied.filter(item => allowed.has(item as MobilePermission)))].join(",");
}
