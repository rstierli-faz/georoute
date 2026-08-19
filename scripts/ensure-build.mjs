#!/usr/bin/env node
import { existsSync } from "node:fs";
import { execSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const distCli = path.join(root, "dist", "cli.js");
const srcCli = path.join(root, "src", "cli.ts");

if (existsSync(distCli) || !existsSync(srcCli)) {
  process.exit(0);
}

process.stderr.write("georoute: dist/ fehlt — baue CLI (npm run build)…\n");
execSync("npm run build", { cwd: root, stdio: "inherit" });
