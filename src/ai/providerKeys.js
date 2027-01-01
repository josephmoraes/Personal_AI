import { existsSync, readFileSync } from "node:fs";
import { parse } from "dotenv";

const envFile = new URL("../../.env", import.meta.url);
export function getProviderKey(name) {
    const values = existsSync(envFile) ? parse(readFileSync(envFile)) : {};
    return (values[name] ?? process.env[name] ?? "").trim();
}
