import { createRoot } from "react-dom/client";
import "../app/globals.css";
import AdminDashboard from "../app/admin-dashboard";
import "./mobile.css";

type Reply = { status: number; body: string; contentType: string };
declare global {
  interface Window {
    __ASTRA_NATIVE__?: boolean;
    ReactNativeWebView: { postMessage: (message: string) => void };
    __astraResolve: (id: number, reply: Reply) => void;
    __astraPermission: (id: number, granted: boolean) => void;
  }
}

window.__ASTRA_NATIVE__ = true;
const pending = new Map<number, { resolve: (r: Response) => void; reject: (e: Error) => void }>();
const permissions = new Map<number, (granted: boolean) => void>();
let sequence = 0;
window.__astraResolve = (id, reply) => {
  const item = pending.get(id);
  if (!item) return;
  pending.delete(id);
  item.resolve(new Response(reply.body, { status: reply.status, headers: { "Content-Type": reply.contentType } }));
};
window.__astraPermission = (id, granted) => { permissions.get(id)?.(granted); permissions.delete(id); };
const originalFetch = window.fetch.bind(window);
window.fetch = async (input, init) => {
  const address = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
  if (address.startsWith("blob:")) return originalFetch(input, init);
  const url = new URL(address, "https://astra.local/");
  if (url.origin !== "https://astra.local" || !url.pathname.startsWith("/api/")) throw new Error("Endereço indisponível.");
  if (url.pathname === "/api/local-mobile-gateway") return Response.json({ running: false, addresses: [] });
  const id = ++sequence, method = init?.method || "GET";
  return new Promise<Response>((resolve, reject) => {
    pending.set(id, { resolve, reject });
    window.ReactNativeWebView.postMessage(JSON.stringify({ type: "rpc", id, path: url.pathname + url.search, method, body: init?.body }));
    setTimeout(() => { if (pending.delete(id)) reject(new Error("A Astra demorou para responder.")); }, 125000);
  });
};
if (navigator.mediaDevices?.getUserMedia) {
  const capture = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);
  navigator.mediaDevices.getUserMedia = async constraints => {
    if (constraints?.audio) {
      const id = ++sequence;
      const granted = await new Promise<boolean>(resolve => {
        permissions.set(id, resolve);
        window.ReactNativeWebView.postMessage(JSON.stringify({ type: "microphone", id }));
      });
      if (!granted) throw new Error("Permissão de microfone negada.");
    }
    return capture(constraints);
  };
}
document.addEventListener("click", event => {
  const link = (event.target as Element | null)?.closest("a");
  if (!link || !/^https?:\/\//i.test(link.href) || link.href.startsWith("https://astra.local/")) return;
  event.preventDefault();
  window.ReactNativeWebView.postMessage(JSON.stringify({ type: "openUrl", url: link.href }));
}, true);
createRoot(document.getElementById("root")!).render(<AdminDashboard mobile />);
