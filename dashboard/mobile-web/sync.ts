type Item = {
  id: string; type: "task" | "note"; title: string; category: string; content: string;
  status: string; updatedAt: string; createdAt: string; dueAt: string | null;
  completedAt: string | null; pinned: boolean; importance: string | null;
};
type Change = { id: string; type: Item["type"]; base: string | null; item: Item | null; conflict?: boolean; attempted?: boolean };
type Snapshot = Record<string, unknown> & { items?: Item[]; notes?: Item[]; candidates?: Item[] };
type State = { snapshots: Record<string, Snapshot>; changes: Change[]; last: string | null };
const snapshotPaths = ["/api/admin", "/api/notes", "/api/personal", "/api/finance", "/api/profile", "/api/wellness", "/api/pending"];

export function mobileSync(namespace: string, remote: (path: string, method: string, body?: unknown) => Promise<Response>) {
  const key = "astra.sync." + namespace;
  let state: State = { snapshots: {}, changes: [], last: null };
  try { state = JSON.parse(localStorage.getItem(key) || "null") ?? state; } catch { /* Empty local copy. */ }
  let connected = false;
  let active = false;
  let queue = Promise.resolve();
  const banner = document.createElement("aside");
  banner.className = "astra-sync-status";
  banner.setAttribute("aria-live", "polite");
  document.body.insertBefore(banner, document.body.firstChild);

  function render() {
    const date = state.last ? new Date(state.last).toLocaleString("pt-BR") : "aguardando";
    banner.textContent = (connected ? "Conectado" : "Desconectado") + " · Última sincronização: " + date;
    if (state.changes.length) banner.append(" · " + state.changes.length + " pendente(s)");
    const problem = state.changes.find(change => change.conflict);
    if (problem) {
      const button = document.createElement("button");
      button.textContent = "Resolver conflito";
      button.onclick = () => {
        const server = state.snapshots["/api/admin"]?.items?.find(item => item.id === problem.id);
        const name = problem.item?.title || server?.title || "item removido";
        if (window.confirm('Aplicar a alteração do celular em “' + name + '”?')) {
          void serialize(async () => {
            if (state.changes.find(change => change.id === problem.id) !== problem) return;
            if (!server && !problem.item) {
              save({ ...state, changes: state.changes.filter(change => change !== problem) });
              return;
            }
            const id = !server && problem.base ? crypto.randomUUID() : problem.id;
            save({ ...state, changes: state.changes.map(change => change === problem ? {
              ...change, id, base: server?.updatedAt ?? null, item: change.item ? { ...change.item, id } : null, conflict: false, attempted: false
            } : change) });
          }).then(refresh).catch(reportStorage);
        }
      };
      const keep = document.createElement("button");
      keep.textContent = "Usar versão do PC";
      keep.onclick = () => {
        if (!window.confirm("Descartar a alteração pendente deste item no celular?")) return;
        void serialize(async () => save({ ...state, changes: state.changes.filter(change => change !== problem) }))
          .then(refresh).catch(reportStorage);
      };
      banner.appendChild(button);
      banner.appendChild(keep);
    }
  }
  function reportStorage() {
    banner.append(" · Não foi possível atualizar a cópia do celular.");
  }
  function save(next: State) {
    localStorage.setItem(key, JSON.stringify(next));
    state = next;
    render();
  }
  function serialize<T>(work: () => Promise<T>) {
    const operation = queue.then(work);
    queue = operation.then(() => undefined, () => undefined);
    return operation;
  }
  function overlay(items: Item[], kind?: Item["type"]) {
    const result = new Map(items.map(item => [item.id, item]));
    for (const change of state.changes) {
      if (kind && change.type !== kind) continue;
      if (change.item) result.set(change.id, change.item);
      else result.delete(change.id);
    }
    return [...result.values()];
  }
  function view(path: string) {
    const saved = state.snapshots[path];
    if (path === "/api/admin" || path === "/api/personal") {
      if (!saved && !state.changes.length) return undefined;
      return { metrics: {}, providers: [], logs: [], automations: [], activities: [], assistantMessages: [],
        ...saved, items: overlay(saved?.items ?? []) };
    }
    if (path === "/api/notes") {
      return { ...saved, notes: overlay(saved?.notes ?? [], "note"), candidates: overlay(saved?.candidates ?? [], "task"), links: saved?.links ?? [] };
    }
    return saved;
  }
  function refresh() {
    if (active) return;
    active = true;
    void serialize(async () => {
      try {
        const admin = await remote("/api/admin", "GET");
        if (!admin.ok) throw new Error("PC indisponível");
        connected = true;
        const snapshots: Record<string, Snapshot> = { ...state.snapshots, "/api/admin": await admin.json() as Snapshot };
        // Salve os dados do PC antes de permitir a resolução de conflitos.
        save({ ...state, snapshots });
        for (const queued of [...state.changes]) {
          if (queued.conflict) continue;
          const change = { ...queued, attempted: true };
          save({ ...state, changes: state.changes.map(value => value === queued ? change : value) });
          const reply = await remote("/api/sync-items", "POST", change);
          if (reply.status === 409) {
            save({ ...state, changes: state.changes.map(value => value === change ? { ...value, conflict: true } : value) });
            continue;
          }
          if (!reply.ok) {
            banner.append(" · O PC ainda não confirmou uma alteração.");
            return;
          }
          const { item } = await reply.json() as { item?: Item };
          const updated = { ...state.snapshots };
          for (const path of ["/api/admin", "/api/personal", "/api/notes"]) {
            const snapshot = updated[path];
            if (!snapshot) continue;
            const field = path !== "/api/notes" ? "items" : change.type === "note" ? "notes" : "candidates";
            updated[path] = { ...snapshot, [field]: [...(snapshot[field] || []).filter(value => value.id !== change.id), ...(item ? [item] : [])] };
          }
          save({ ...state, snapshots: updated, changes: state.changes.filter(value => value !== change) });
        }
        let all = true;
        await Promise.all(snapshotPaths.filter(path => path !== "/api/admin").map(async path => {
          const response = await remote(path, "GET");
          if (response.ok) snapshots[path] = await response.json() as Snapshot;
          else all = false;
        }));
        snapshots["/api/admin"] = state.snapshots["/api/admin"];
        save({ ...state, snapshots, last: all && !state.changes.length ? new Date().toISOString() : state.last });
        window.dispatchEvent(new Event("astra-synced"));
      } catch {
        connected = false;
        render();
      } finally { active = false; }
    });
  }
  render();
  refresh();
  window.addEventListener("online", refresh);
  document.addEventListener("visibilitychange", () => { if (!document.hidden) refresh(); });
  setInterval(() => { if (!document.hidden) refresh(); }, 15000);

  return async function syncRequest(path: string, method: string, body?: BodyInit | null) {
    if (method === "GET" && snapshotPaths.includes(path)) {
      const data = view(path);
      if (data) return Response.json(data);
      const response = await remote(path, method);
      const local = view(path);
      if (!response.ok && local) return Response.json(local);
      if (response.ok) await serialize(async () => {
        save({ ...state, snapshots: { ...state.snapshots, [path]: await response.clone().json() as Snapshot } });
      });
      return response;
    }
    if (method === "POST" && typeof body === "string" && (path === "/api/notes" || path === "/api/personal")) {
      const input = JSON.parse(body);
      const note = path === "/api/notes";
      const action = input.action;
      const prior = overlay(state.snapshots["/api/admin"]?.items ?? []).find(item => item.id === input.id);
      const supported = note ? ["create", "update", "pin", "delete"].includes(action) :
        (action === "create" && input.type === "task") || (prior?.type === "task" && ["taskUpdate", "toggle", "delete"].includes(action));
      if (supported) {
        try {
          const response = await serialize(async () => {
            const id = action === "create" ? crypto.randomUUID() : String(input.id);
            const type = note ? "note" : "task";
            const current = overlay(state.snapshots["/api/admin"]?.items ?? []).find(item => item.id === id && item.type === type);
            if (action !== "create" && !current) return Response.json({ error: "Item indisponível na cópia local." }, { status: 409 });
            const existing = state.changes.find(change => change.id === id);
            if (existing?.attempted && !existing.conflict) {
              return Response.json({ error: "Aguarde a confirmação da alteração anterior para editar este item novamente." }, { status: 409 });
            }
            const now = new Date().toISOString();
            const item: Item | null = action === "delete" ? null : {
              id, type, title: input.title ?? current?.title ?? "", content: input.content ?? current?.content ?? "",
              category: input.category ?? current?.category ?? "Pessoal",
              status: action === "toggle" ? current?.status === "done" ? "open" : "done" : current?.status ?? "open",
              pinned: input.pinned ?? current?.pinned ?? false, importance: input.importance ?? current?.importance ?? null,
              dueAt: "dueAt" in input ? input.dueAt || null : current?.dueAt ?? null,
              createdAt: current?.createdAt ?? now, updatedAt: now,
              completedAt: action === "toggle" ? current?.status === "done" ? null : now : current?.completedAt ?? null
            };
            if (item && (!item.title.trim() || item.title.length > (note ? 160 : 200) || !item.category.trim() || item.category.length > 60 || item.content.length > 100000)) {
              return Response.json({ error: "Confira título, categoria e conteúdo." }, { status: 400 });
            }
            const base = existing ? existing.base : current?.updatedAt ?? null;
            const changes = state.changes.filter(change => change.id !== id);
            if (item || base !== null) changes.push({ id, type, base, item, conflict: existing?.conflict });
            save({ ...state, changes });
            return Response.json({ id, item, ok: true });
          });
          refresh();
          return response;
        } catch {
          return Response.json({ error: "Não foi possível salvar a alteração no celular." }, { status: 507 });
        }
      }
    }
    const response = await remote(path, method, body);
    if (method === "POST" && response.ok) refresh();
    return response;
  };
}
