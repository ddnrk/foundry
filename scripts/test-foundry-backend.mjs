import { existsSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { join } from "node:path";

const root = fileURLToPath(new URL("../", import.meta.url));
const localPython = join(
  root,
  "foundry_backend",
  ".venv",
  process.platform === "win32" ? "Scripts/python.exe" : "bin/python",
);
const python = existsSync(localPython)
  ? localPython
  : process.platform === "win32"
    ? "python"
    : "python3";
const result = spawnSync(
  python,
  ["-m", "pytest", "foundry_backend/tests", ...process.argv.slice(2)],
  {
    cwd: root,
    stdio: "inherit",
  },
);
if (result.error)
  console.error(
    `Cannot run backend tests: ${result.error.message}. See FOUNDRY_README.md.`,
  );
process.exit(result.status ?? 1);
