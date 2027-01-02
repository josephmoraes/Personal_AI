// Compatibilidade com rotas antigas. Nenhuma conexão externa é realizada.
export function bridgeConfigured() { return false; }
export async function bridgeRequest<T>(_path: string, _init: RequestInit = {}): Promise<T> {
  void _path; void _init;
  throw new Error("A integração foi descontinuada.");
}
export async function readBridge<T>(_path: string): Promise<{ connected: true; data: T } | { connected: false; error: string }> {
  void _path;
  return { connected: false, error: "Integração descontinuada." };
}
