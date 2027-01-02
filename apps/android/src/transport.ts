import nacl from "tweetnacl";
import { fromByteArray, toByteArray } from "base64-js";
import { getRandomBytes } from "expo-crypto";
import * as SecureStore from "expo-secure-store";

nacl.setPRNG((target, length) => target.set(getRandomBytes(length)));
export type Connection = { host: string; port: number; key: string; token?: string };
const storageKey = "astra.connection.v1";
export function needsLocalAddress(connection: Connection) {
  return /^100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\./.test(connection.host);
}
function privateHost(host: string) {
  const parts = host.split(".");
  if (parts.length !== 4 || parts.some(p => !/^\d{1,3}$/.test(p) || Number(p) > 255 || String(Number(p)) !== p)) return false;
  const [a, b] = parts.map(Number);
  return a === 10 || a === 192 && b === 168 || a === 172 && b >= 16 && b <= 31;
}
function encode(s: string) {
  const escaped = encodeURIComponent(s), bytes: number[] = [];
  for (let i = 0; i < escaped.length; i++) {
    if (escaped[i] === "%") { bytes.push(parseInt(escaped.slice(i + 1, i + 3), 16)); i += 2; }
    else bytes.push(escaped.charCodeAt(i));
  }
  return Uint8Array.from(bytes);
}
function decode(bytes: Uint8Array) {
  return decodeURIComponent(Array.from(bytes, n => "%" + n.toString(16).padStart(2, "0")).join(""));
}
export function parseConnection(qr: string): Connection {
  if (!qr.startsWith("astra1:")) throw new Error("QR Code da Astra inválido.");
  try {
    const c = JSON.parse(decode(toByteArray(qr.slice(7)))) as Connection;
    if (!privateHost(c.host) || c.port !== 3180 || toByteArray(c.key).length !== 32) throw new Error();
    return { host: c.host, port: c.port, key: c.key };
  } catch { throw new Error("QR Code da Astra inválido."); }
}
export async function readConnection(): Promise<Connection | null> {
  const value = await SecureStore.getItemAsync(storageKey);
  if (!value) return null;
  try {
    const c = JSON.parse(value) as Connection;
    return (privateHost(c.host) || (c.token && needsLocalAddress(c))) && c.port === 3180 && toByteArray(c.key).length === 32 ? c : null;
  }
  catch { return null; }
}
export async function saveConnection(c: Connection | null) {
  if (c) await SecureStore.setItemAsync(storageKey, JSON.stringify(c), { keychainAccessible: SecureStore.AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY });
  else await SecureStore.deleteItemAsync(storageKey);
}
export function connectionStorageScope(connection: Connection) {
  return fromByteArray(nacl.hash(encode(connection.token || "")).slice(0, 18));
}
export async function request<T>(connection: Connection, input: Record<string, unknown>, timeout = 120000): Promise<T> {
  if (!privateHost(connection.host) || connection.port !== 3180) throw new Error("Endereço local inválido.");
  const serverKey = toByteArray(connection.key);
  if (serverKey.length !== 32) throw new Error("Chave de conexão inválida.");
  const ephemeral = nacl.box.keyPair(), nonce = nacl.randomBytes(24);
  const plain = encode(JSON.stringify({ ...input, token: connection.token, timestamp: Date.now() }));
  const ciphertext = nacl.box(plain, nonce, serverKey, ephemeral.secretKey);
  const controller = new AbortController(), timer = setTimeout(() => controller.abort(), timeout);
  try {
    const response = await fetch(`http://${connection.host}:${connection.port}/v1`, {
      method: "POST", headers: { "Content-Type": "application/json" }, signal: controller.signal,
      body: JSON.stringify({ publicKey: fromByteArray(ephemeral.publicKey), nonce: fromByteArray(nonce), ciphertext: fromByteArray(ciphertext) })
    });
    if (!response.ok) throw new Error("Conexão recusada pela Astra.");
    const envelope = await response.json() as { nonce: string; ciphertext: string };
    const opened = nacl.box.open(toByteArray(envelope.ciphertext), toByteArray(envelope.nonce), serverKey, ephemeral.secretKey);
    if (!opened) throw new Error("A identidade da Astra não pôde ser verificada.");
    const result = JSON.parse(decode(opened)) as { status: number; data: T & { error?: string } };
    if (result.status < 200 || result.status >= 300) throw new Error(result.data.error || "Ação não concluída.");
    return result.data;
  } catch (e) {
    if (e instanceof TypeError || e instanceof Error && e.name === "AbortError") throw new Error("Não foi possível conectar. Confira a rede e se a Astra está ligada no PC.");
    throw e;
  } finally { clearTimeout(timer); ephemeral.secretKey.fill(0); }
}
