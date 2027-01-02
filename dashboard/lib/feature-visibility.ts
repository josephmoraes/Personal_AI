export const optionalFeatures = [
  { id: "status", label: "Status", description: "Indicadores técnicos do sistema." },
  { id: "ai", label: "IA", description: "Provedores e diagnóstico de inteligência artificial." },
  { id: "memory", label: "Memória", description: "Administração da memória das integrações." },
  { id: "reports", label: "Relatórios", description: "Métricas e relatórios administrativos." },
  { id: "logs", label: "Logs", description: "Registro técnico de atividades e erros." },
  { id: "users", label: "Usuários", description: "Administração de usuários e dispositivos." },
] as const;

export type FeatureId = typeof optionalFeatures[number]["id"];
export type FeatureVisibility = Record<FeatureId, boolean>;

export function featureVisibility(value: unknown): FeatureVisibility {
  const input = value && typeof value === "object" ? value as Record<string, unknown> : {};
  return Object.fromEntries(optionalFeatures.map(({ id }) => [id, input[id] === true])) as FeatureVisibility;
}

export const featureByPage: Record<string, FeatureId> = {
  Status: "status", IA: "ai",
  Memória: "memory", Relatórios: "reports", Logs: "logs", Usuários: "users",
};
