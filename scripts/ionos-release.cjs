"use strict";

const Client = require("ssh2-sftp-client");
const crypto = require("node:crypto");
const fs = require("node:fs");
const path = require("node:path");
const posix = path.posix;

const HOST = "access-5021514183.webspace-host.com";
const PORT = 22;
const TRUSTED_HOST_KEYS = new Set([
  "J4oM+B2g7zZWAI3DolXR1e4vdIMrGO301kEN14/slsQ",
  "psLDE8kfhoS9GWrc/GTrdlPvyKPcWcGZv2JxOCvwF3w",
  "1gx2w8Rtv3wCgi7Jh8myf/KVd72cRQbow03UP8P095Q",
]);

function required(name) {
  const value = process.env[name];
  if (!value || !value.trim()) throw new Error("Falta configurar " + name + " en GitHub.");
  return value.trim();
}

function safeRemoteDir() {
  const raw = required("IONOS_REMOTE_DIR");
  if (raw.includes("..") || raw.includes("\\0") || raw === "/") {
    throw new Error("IONOS_REMOTE_DIR debe ser una carpeta dedicada, no la raíz del servidor.");
  }
  return "/" + raw.replace(/^\\/+|\\/+$/g, "");
}

async function checkHttp(url) {
  let lastError;
  for (let attempt = 1; attempt <= 8; attempt++) {
    try {
      const response = await fetch(url, { redirect: "follow", signal: AbortSignal.timeout(12000), headers: { "cache-control": "no-cache" } });
      const body = await response.text();
      if (response.ok && /<html[\\s>]/i.test(body) && /SHOW OS/i.test(body)) return;
      lastError = new Error("Health check HTTP no válido: " + response.status);
    } catch (error) {
      lastError = error;
    }
    await new Promise(resolve => setTimeout(resolve, 5000));
  }
  throw lastError || new Error("Health check fallido.");
}

async function main() {
  const username = required("IONOS_SFTP_USER");
  const password = required("IONOS_SFTP_PASSWORD");
  const remoteDir = safeRemoteDir();
  const sourceDir = path.resolve(required("DEPLOY_SOURCE_DIR"));
  const siteUrl = required("SITE_URL");
  if (!fs.existsSync(path.join(sourceDir, "index.html"))) throw new Error("El origen no contiene index.html.");

  const runId = String(process.env.GITHUB_RUN_ID || Date.now()).replace(/[^a-zA-Z0-9_-]/g, "");
  const parent = posix.dirname(remoteDir);
  const base = posix.basename(remoteDir);
  const stageDir = posix.join(parent, "." + base + ".stage-" + runId);
  const previousDir = posix.join(parent, "." + base + ".previous-" + runId);
  const backupDir = path.resolve("deploy-backup/site");
  fs.rmSync("deploy-backup", { recursive: true, force: true });
  fs.mkdirSync("deploy-backup", { recursive: true });

  const sftp = new Client("SHOW OS Academy release");
  let connected = false;
  let previousMoved = false;
  let newMoved = false;
  let backupExists = false;

  try {
    await sftp.connect({
      host: HOST, port: PORT, username, password,
      readyTimeout: 20000, keepaliveInterval: 10000,
      hostVerifier: key => Buffer.isBuffer(key) && TRUSTED_HOST_KEYS.has(crypto.createHash("sha256").update(key).digest("base64")),
    });
    connected = true;

    const parentType = await sftp.exists(parent);
    if (parentType !== "d") throw new Error("No existe la carpeta padre del destino SFTP: " + parent);
    const currentType = await sftp.exists(remoteDir);
    if (currentType && currentType !== "d") throw new Error("El destino remoto existe pero no es un directorio.");

    if (currentType === "d") {
      const entries = await sftp.list(remoteDir);
      if (entries.length) {
        fs.mkdirSync(backupDir, { recursive: true });
        await sftp.downloadDir(remoteDir, backupDir);
        backupExists = true;
      }
    }

    await sftp.rmdir(stageDir, true).catch(() => {});
    await sftp.uploadDir(sourceDir, stageDir);

    if (currentType === "d") {
      await sftp.rename(remoteDir, previousDir);
      previousMoved = true;
    }
    await sftp.rename(stageDir, remoteDir);
    newMoved = true;

    try {
      await checkHttp(siteUrl);
    } catch (healthError) {
      if (newMoved) {
        await sftp.rename(remoteDir, stageDir);
        newMoved = false;
      }
      if (previousMoved) {
        await sftp.rename(previousDir, remoteDir);
        previousMoved = false;
      }
      await sftp.rmdir(stageDir, true).catch(() => {});
      throw new Error("Health check fallido; versión anterior restaurada. " + healthError.message);
    }

    if (previousMoved) {
      await sftp.rmdir(previousDir, true);
      previousMoved = false;
    }

    const output = process.env.GITHUB_OUTPUT;
    if (output) fs.appendFileSync(output, "backup_exists=" + String(backupExists) + "\\n");
    console.log("Publicación y health check correctos: " + siteUrl);
    console.log("Backup previo descargado: " + String(backupExists));
  } catch (error) {
    if (connected) {
      if (newMoved && previousMoved) {
        await sftp.rmdir(remoteDir, true).catch(() => {});
        await sftp.rename(previousDir, remoteDir).catch(() => {});
      }
      await sftp.rmdir(stageDir, true).catch(() => {});
    }
    throw error;
  } finally {
    if (connected) await sftp.end().catch(() => {});
  }
}

main().catch(error => {
  console.error("Despliegue Academy detenido: " + (error?.message || "error desconocido"));
  process.exitCode = 1;
});
