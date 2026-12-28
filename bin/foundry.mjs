#!/usr/bin/env node
/**
 * CLI entry point for FOUNDRY (built on @openhands/agent-canvas).
 * Launches the full FOUNDRY stack: OpenHands Agent Server, Automation backend,
 * FOUNDRY Orchestrator sidecar, ingress proxy, and pre-built static UI.
 */

import { existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = dirname(fileURLToPath(import.meta.url));
const BUILD_DIR = join(__dirname, "..", "build");

if (!existsSync(BUILD_DIR) && !process.argv.includes("--backend-only")) {
  console.error(`No frontend build found at ${BUILD_DIR}. Run 'npm run build' first.`);
  process.exit(1);
}

const { main } = await import("../scripts/dev-with-automation.mjs");

main({
  bannerTitle: "FOUNDRY — Autonomous AI Development Orchestrator",
  staticMode: true,
  staticDir: BUILD_DIR,
  mode: "foundry",
  isPublic: process.argv.includes("--public"),
}).catch((err) => {
  console.error(`Fatal error: ${err.message}`);
  process.exit(1);
});
