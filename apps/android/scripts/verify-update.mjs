import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const require = createRequire(resolve(root, "package.json"));
const pkg = require("./package.json");
const eas = JSON.parse(readFileSync(resolve(root, "eas.json"), "utf8"));
const testId = "00000000-0000-4000-8000-000000000000";
const cli = require.resolve("expo/bin/cli");
const config = JSON.parse(execFileSync(process.execPath, [cli, "config", "--type", "public", "--json"], {
  cwd: root, encoding: "utf8", env: { ...process.env, EXPO_PROJECT_ID: testId, EXPO_NO_TELEMETRY: "1", NO_COLOR: "1" }
}));
assert.ok(pkg.dependencies["expo-updates"], "expo-updates ausente");
assert.equal(config.updates?.enabled, true);
assert.equal(config.updates?.url, `https://u.expo.dev/${testId}`);
assert.equal(config.extra?.eas?.projectId, testId);
assert.equal(config.runtimeVersion?.policy, "fingerprint");
assert.equal(eas.build.preview.channel, "preview");
assert.equal(eas.build.preview.android.buildType, "apk");
console.log("Configuração de atualização Android validada localmente. Nenhuma publicação realizada.");
