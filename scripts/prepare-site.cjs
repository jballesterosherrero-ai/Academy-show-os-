"use strict";
const fs = require("node:fs");
const path = require("node:path");

const root = process.cwd();
const destination = path.join(root, "deploy-site");
const excludedNames = new Set([".git", ".github", "node_modules", "scripts", "deploy-backup", "deploy-site", "rollback-site"]);
const excludedFiles = new Set(["README.md", ".gitignore", ".gitattributes"]);

fs.rmSync(destination, { recursive: true, force: true });
fs.mkdirSync(destination, { recursive: true });

function copyTree(source, target) {
  for (const entry of fs.readdirSync(source, { withFileTypes: true })) {
    if (excludedNames.has(entry.name) || excludedFiles.has(entry.name) || entry.name.startsWith(".env")) continue;
    const from = path.join(source, entry.name);
    const to = path.join(target, entry.name);
    if (entry.isDirectory()) {
      fs.mkdirSync(to, { recursive: true });
      copyTree(from, to);
    } else if (entry.isFile()) {
      fs.copyFileSync(from, to);
    }
  }
}

copyTree(root, destination);
if (!fs.existsSync(path.join(destination, "index.html"))) {
  throw new Error("La carpeta de publicación no contiene index.html");
}
console.log("Carpeta web preparada en deploy-site.");
