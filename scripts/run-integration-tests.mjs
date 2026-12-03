import { spawn } from "node:child_process";
import path from "node:path";

const vitestBin = path.resolve(process.cwd(), "node_modules/vitest/vitest.mjs");

const child = spawn(
  process.execPath,
  [
    vitestBin,
    "run",
    "--no-file-parallelism",
    "--testTimeout=15000",
    "tests/integration",
  ],
  {
  stdio: "inherit",
  env: {
    ...process.env,
    RUN_DB_INTEGRATION: "true",
  },
});

child.on("exit", (code, signal) => {
  if (signal) {
    process.kill(process.pid, signal);
    return;
  }
  process.exit(code ?? 1);
});
