import { useMemo, useRef, useState, type ComponentType, type RefAttributes } from "react";
import { Alert, Linking, PermissionsAndroid, Platform, Pressable, StyleSheet, Text, View } from "react-native";
import * as Updates from "expo-updates";
import { WebView as NativeWebView, type WebViewMessageEvent } from "react-native-webview";
import type { AndroidWebViewProps } from "react-native-webview/lib/WebViewTypes";
import { connectionStorageScope, request, type Connection } from "../transport";
import html from "../generated/desktop.json";

type Reply = { status: number; body: string; contentType: string };
type WebHandle = { injectJavaScript: (code: string) => void };
const WebView = NativeWebView as unknown as ComponentType<AndroidWebViewProps & RefAttributes<WebHandle>>;
const literal = (value: unknown) => JSON.stringify(value).replace(/</g, "\\u003c").replace(/\u2028/g, "\\u2028").replace(/\u2029/g, "\\u2029");

export default function DesktopWorkspace({ connection, disconnect, changeAddress }: {
  connection: Connection; disconnect: () => void; changeAddress?: () => void;
}) {
  const web = useRef<WebHandle>(null);
  const [failed, setFailed] = useState(false);
  const [updating, setUpdating] = useState(false);
  const workspace = useMemo(() => ({
    html: html.replace("<body>", "<body><script>window.__astraStorageScope=" + literal(connectionStorageScope(connection)) + ";</script>"),
    baseUrl: "https://astra.local/"
  }), [connection]);
  async function checkUpdates() {
    if (updating) return;
    if (!Updates.isEnabled) {
      Alert.alert("Atualizações indisponíveis", "Use a versão instalada pelo APK de teste da Astra.");
      return;
    }
    setUpdating(true);
    try {
      const result = await Updates.checkForUpdateAsync();
      if (!result.isAvailable) {
        Alert.alert("Astra atualizada", "Nenhuma atualização disponível para esta versão.");
        return;
      }
      await Updates.fetchUpdateAsync();
      Alert.alert("Atualização pronta", "Reabra a Astra para aplicar a atualização.", [
        { text: "Mais tarde", style: "cancel" },
        { text: "Reiniciar", onPress: () => { void Updates.reloadAsync().catch(() => Alert.alert("Reinicie o app manualmente.")); } }
      ]);
    } catch {
      Alert.alert("Falha ao atualizar", "Confira a conexão com a internet e tente novamente.");
    } finally { setUpdating(false); }
  }
  const inject = (code: string) => web.current?.injectJavaScript(code + ";true;");
  async function message(event: WebViewMessageEvent) {
    let input: { type?: string; id?: number; path?: string; method?: string; body?: string; url?: string };
    try { input = JSON.parse(event.nativeEvent.data); } catch { return; }
    if (input.type === "openUrl" && typeof input.url === "string" && /^https:\/\//i.test(input.url)) {
      void Linking.openURL(input.url).catch(() => {}); return;
    }
    if (!Number.isSafeInteger(input.id) || Number(input.id) < 1) return;
    const id = Number(input.id);
    if (input.type === "microphone") {
      let granted = Platform.OS !== "android";
      try { if (Platform.OS === "android") granted = await PermissionsAndroid.request(PermissionsAndroid.PERMISSIONS.RECORD_AUDIO) === PermissionsAndroid.RESULTS.GRANTED; } catch { granted = false; }
      inject(`window.__astraPermission?.(${id},${granted})`); return;
    }
    if (input.type !== "rpc" || typeof input.path !== "string" || !input.path.startsWith("/api/") ||
      !["GET", "POST"].includes(input.method || "") || input.body !== undefined && (typeof input.body !== "string" || input.body.length > 1600000)) return;
    let reply: Reply;
    try {
      const timeout = input.path.startsWith("/api/assistant") || input.path === "/api/local-ai-chat" ? 120000 : 6500;
      reply = await request<Reply>(connection, { method: "POST", action: "desktopRpc", body: { path: input.path, method: input.method, body: input.body } }, timeout);
    } catch (e) {
      reply = { status: 503, contentType: "application/json", body: JSON.stringify({ error: e instanceof Error ? e.message : "A Astra está indisponível." }) };
    }
    inject(`window.__astraResolve?.(${id},${literal(reply)})`);
  }
  return <View style={styles.root}>
    <View style={styles.header}><View style={styles.orb}/><Text style={styles.brand}>Astra</Text>
      {changeAddress && <Pressable accessibilityRole="button" onPress={changeAddress}>
        <Text style={styles.action}>Conectar ao Wi-Fi</Text>
      </Pressable>}
      <Pressable accessibilityRole="button" disabled={updating} onPress={() => void checkUpdates()}>
        <Text style={styles.action}>{updating ? "Atualizando…" : "Atualizar"}</Text>
      </Pressable>
      <Pressable accessibilityRole="button" onPress={() => Alert.alert("Remover pareamento?", "As alterações pendentes deixarão de estar disponíveis neste pareamento.",
        [{ text: "Cancelar", style: "cancel" }, { text: "Desparear", style: "destructive", onPress: () => {
          inject("localStorage.removeItem(" + literal("astra.sync." + connectionStorageScope(connection)) + ")");
          disconnect();
        } }])}>
        <Text style={styles.action}>Desparear</Text></Pressable></View>
    {failed ? <View style={styles.error}><Text style={styles.brand}>Não foi possível abrir a central.</Text>
      <Pressable onPress={() => setFailed(false)}><Text style={styles.action}>Tentar novamente</Text></Pressable></View> :
      <WebView ref={web} source={workspace} style={styles.web}
        originWhitelist={["*"]} onShouldStartLoadWithRequest={r => r.url === "about:blank" || r.url.startsWith("https://astra.local/")}
        onMessage={event => void message(event)} onError={() => setFailed(true)}
        javaScriptEnabled domStorageEnabled allowFileAccess={false} mixedContentMode="never"
        setSupportMultipleWindows={false} />}
  </View>;
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: "#0a1116", paddingTop: Platform.OS === "android" ? 28 : 0 },
  header: { minHeight: 44, flexDirection: "row", alignItems: "center", paddingHorizontal: 14, gap: 9, borderBottomWidth: 1, borderColor: "#26352f" },
  orb: { width: 19, height: 19, borderRadius: 10, backgroundColor: "#59d5ab" },
  brand: { color: "#eef7f1", fontSize: 17, fontWeight: "700", flexShrink: 1 },
  action: { color: "#79d9b7", fontSize: 13, padding: 8 }, web: { flex: 1, backgroundColor: "#0a1116" },
  error: { flex: 1, alignItems: "center", justifyContent: "center", gap: 10 }
});
