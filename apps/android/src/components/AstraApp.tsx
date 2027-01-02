import { useEffect, useState } from "react";
import { ActivityIndicator, Alert, KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { CameraView, useCameraPermissions } from "expo-camera";
import DesktopWorkspace from "./DesktopWorkspace";
import { needsLocalAddress, parseConnection, readConnection, request, saveConnection, type Connection } from "../transport";

export default function AstraApp() {
  const [connection, setConnection] = useState<Connection | null>(null);
  const [ready, setReady] = useState(false);
  const [scan, setScan] = useState(false);
  const [changingAddress, setChangingAddress] = useState(false);
  const [code, setCode] = useState("");
  const [qr, setQr] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [permission, askPermission] = useCameraPermissions();
  useEffect(() => { void readConnection().then(setConnection).catch(() => setError("Não foi possível ler a conexão salva.")).finally(() => setReady(true)); }, []);
  async function accept(value: string) {
    try {
      const parsed = parseConnection(value.trim());
      if (changingAddress && connection?.token) {
        if (parsed.key !== connection.key) throw new Error("Use o QR Code da Astra do mesmo computador.");
        parsed.token = connection.token;
        await saveConnection(parsed);
        setChangingAddress(false);
      }
      setConnection(parsed); setScan(false); setQr(""); setError("");
    }
    catch (e) { setScan(false); setError(e instanceof Error ? e.message : "QR inválido."); }
  }
  async function openScan() {
    const granted = permission?.granted || (await askPermission()).granted;
    if (granted) { setError(""); setScan(true); } else setError("Permita o acesso à câmera para escanear o QR Code.");
  }
  async function pair() {
    if (!connection || !/^[A-Z0-9]{8}$/.test(code.trim().toUpperCase())) { setError("Informe o código de 8 caracteres."); return; }
    setBusy(true); setError("");
    try {
      const result = await request<{ token: string }>(connection, { method: "POST", action: "pair", body: { code: code.trim().toUpperCase(), name: "Astra Android" } });
      const next = { ...connection, token: result.token }; await saveConnection(next); setConnection(next); setCode("");
    } catch (e) { setError(e instanceof Error ? e.message : "Falha no pareamento."); }
    finally { setBusy(false); }
  }
  async function disconnect() {
    let revoked = true;
    try { if (connection?.token) await request(connection, { method: "DELETE" }); } catch { revoked = false; }
    await saveConnection(null); setConnection(null);
    if (!revoked) Alert.alert("Conexão removida", "Revogue o aparelho em Usuários na Astra do computador quando estiver disponível.");
  }
  if (!ready) return <View style={styles.center}><ActivityIndicator color="#59d5ab"/></View>;
  if (connection?.token && !changingAddress) return <DesktopWorkspace connection={connection} disconnect={() => void disconnect()}
    changeAddress={needsLocalAddress(connection) ? () => setChangingAddress(true) : undefined}/>;
  return <KeyboardAvoidingView style={styles.root} behavior={Platform.OS === "ios" ? "padding" : undefined}>
    <ScrollView contentContainerStyle={styles.onboard} keyboardShouldPersistTaps="handled">
      <View style={styles.orb}/><Text style={styles.title}>Astra</Text><Text style={styles.sub}>Sua central pessoal no Android</Text>
      {scan ? <><CameraView style={styles.camera} facing="back" barcodeScannerSettings={{ barcodeTypes: ["qr"] }} onBarcodeScanned={({ data }) => void accept(data)}/>
        <Pressable style={styles.button} onPress={() => setScan(false)}><Text style={styles.buttonText}>Cancelar câmera</Text></Pressable></> : <>
        <Text style={styles.heading}>Conectar ao computador</Text><Text style={styles.sub}>Na Astra do computador, abra Configurações e ative a conexão Android.</Text>
        <Pressable style={styles.button} onPress={() => void openScan()}><Text style={styles.buttonText}>Escanear QR Code</Text></Pressable>
        <TextInput style={styles.input} value={qr} onChangeText={setQr} placeholder="Ou cole o código de conexão" placeholderTextColor="#80958f" autoCapitalize="none"/>
        <Pressable style={styles.secondary} onPress={() => void accept(qr)}><Text style={styles.label}>Usar código de conexão</Text></Pressable>
        {changingAddress && <Pressable style={styles.secondary} onPress={() => {setChangingAddress(false);setError("");}}><Text style={styles.label}>Voltar à cópia offline</Text></Pressable>}
        {connection && !changingAddress && <><Text style={styles.heading}>Código de pareamento</Text><TextInput style={styles.input} value={code} onChangeText={setCode} placeholder="Código de 8 caracteres" placeholderTextColor="#80958f" autoCapitalize="characters"/>
          <Pressable style={styles.button} disabled={busy} onPress={() => void pair()}><Text style={styles.buttonText}>{busy ? "Conectando…" : "Conectar Astra"}</Text></Pressable></>}
      </>}
      {error ? <Text style={styles.error}>{error}</Text> : null}
    </ScrollView>
  </KeyboardAvoidingView>;
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: "#0a1116", paddingTop: Platform.OS === "android" ? 28 : 0 }, center: { flex: 1, backgroundColor: "#0a1116", justifyContent: "center" },
  onboard: { padding: 24, gap: 15, flexGrow: 1, justifyContent: "center" }, orb: { width: 52, height: 52, borderRadius: 26, backgroundColor: "#59d5ab" },
  title: { color: "#edf7f2", fontSize: 34, fontWeight: "700" }, heading: { color: "#edf7f2", fontSize: 20, fontWeight: "700" },
  sub: { color: "#acbdb6", fontSize: 15, lineHeight: 22 }, camera: { height: 300, borderRadius: 15, overflow: "hidden" },
  button: { backgroundColor: "#59d5ab", borderRadius: 12, padding: 14, alignItems: "center" }, buttonText: { color: "#0b2118", fontWeight: "700" },
  secondary: { padding: 10, alignItems: "center" }, label: { color: "#83dfbc", fontWeight: "600" },
  input: { color: "#edf7f2", borderWidth: 1, borderColor: "#34453d", borderRadius: 10, padding: 12, fontSize: 16 }, error: { color: "#ffb5ae" }
});
