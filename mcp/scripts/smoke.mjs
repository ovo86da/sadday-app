#!/usr/bin/env node
/**
 * Comprueba que el servidor MCP empaquetado arranca y publica sus herramientas.
 *
 *   node scripts/smoke.mjs                          → dist/bundle.cjs con este Node
 *   node scripts/smoke.mjs bin/sadday-mcp-linux-x64 → un binario
 *
 * Que `npm run bundle` termine bien no prueba que lo generado funcione. No hace
 * falta backend: ni el saludo ni la lista de herramientas llaman a la API.
 * Todo lo que no sea la respuesta esperada sale con 1.
 */
import { spawn } from "node:child_process";

const PLAZO_MS = 20_000;
const objetivo = process.argv[2] ?? "dist/bundle.cjs";
const [comando, args] = /\.c?js$/.test(objetivo)
  ? [process.execPath, [objetivo]]
  : [objetivo, []];

const hijo = spawn(comando, args, {
  stdio: ["pipe", "pipe", "pipe"],
  env: { ...process.env, SADDAY_API_URL: "http://127.0.0.1:1", SADDAY_API_KEY: "smoke" },
});

let terminado = false;
let salida = "";
let errores = "";

function terminar(codigo, mensaje) {
  if (terminado) return;
  terminado = true;
  clearTimeout(plazo);
  hijo.kill();
  (codigo === 0 ? console.log : console.error)(mensaje);
  if (codigo !== 0 && errores) console.error(errores.trim());
  process.exitCode = codigo;
}
const fallo = (motivo) => terminar(1, `FALLO ${objetivo}: ${motivo}`);
const plazo = setTimeout(() => fallo(`sin respuesta en ${PLAZO_MS / 1000} s`), PLAZO_MS);

const enviar = (mensaje) => hijo.stdin.write(`${JSON.stringify({ jsonrpc: "2.0", ...mensaje })}\n`);

function recibir(linea) {
  let mensaje;
  try {
    mensaje = JSON.parse(linea);
  } catch {
    return fallo(`stdout no es JSON: ${linea.slice(0, 200)}`);
  }
  if (mensaje.error) return fallo(JSON.stringify(mensaje.error));
  if (mensaje.id === 1) {
    enviar({ method: "notifications/initialized" });
    enviar({ id: 2, method: "tools/list" });
  } else if (mensaje.id === 2) {
    const total = mensaje.result?.tools?.length ?? 0;
    if (total === 0) return fallo("no publica ninguna herramienta");
    terminar(0, `OK ${objetivo}: arranca y publica ${total} herramientas`);
  }
}

hijo.on("error", (error) => fallo(error.message));
hijo.on("close", (codigo, senal) => fallo(`terminó antes de responder (código ${codigo}, señal ${senal})`));
hijo.stdin.on("error", () => {}); // si el proceso muere, lo cuenta "close"
hijo.stderr.on("data", (trozo) => { errores += trozo; });
hijo.stdout.setEncoding("utf8");
hijo.stdout.on("data", (trozo) => {
  salida += trozo;
  const lineas = salida.split("\n");
  salida = lineas.pop();
  lineas.filter((linea) => linea.trim()).forEach(recibir);
});

enviar({
  id: 1,
  method: "initialize",
  params: {
    protocolVersion: "2025-06-18",
    capabilities: {},
    clientInfo: { name: "smoke", version: "1.0.0" },
  },
});
