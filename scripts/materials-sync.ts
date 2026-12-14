import path from "node:path";
import dotenv from "dotenv";

interface CliOptions {
  compileOnly: boolean;
  upsertOnly: boolean;
  force: boolean;
  useAi: boolean;
  skipEmbeddings: boolean;
  verifySqlSandbox: boolean;
  subjectFilter?: string;
  envPath: string;
  materialsRoot: string;
}

function parseArgs(argv: string[]): CliOptions {
  const opts: CliOptions = {
    compileOnly: false,
    upsertOnly: false,
    force: false,
    useAi: true,
    skipEmbeddings: false,
    verifySqlSandbox: true,
    envPath: ".env.local",
    materialsRoot: "materials",
  };

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === "--compile-only") opts.compileOnly = true;
    else if (arg === "--upsert-only") opts.upsertOnly = true;
    else if (arg === "--force") opts.force = true;
    else if (arg === "--no-ai") opts.useAi = false;
    else if (arg === "--skip-embeddings") opts.skipEmbeddings = true;
    else if (arg === "--no-sql-sandbox") opts.verifySqlSandbox = false;
    else if (arg === "--subject" && argv[i + 1]) {
      opts.subjectFilter = argv[++i];
    } else if (arg.startsWith("--subject=")) {
      opts.subjectFilter = arg.slice("--subject=".length);
    } else if (arg === "--env" && argv[i + 1]) {
      opts.envPath = argv[++i];
    } else if (arg.startsWith("--env=")) {
      opts.envPath = arg.slice("--env=".length);
    } else if (arg === "--dir" && argv[i + 1]) {
      opts.materialsRoot = argv[++i];
    } else if (arg.startsWith("--dir=")) {
      opts.materialsRoot = arg.slice("--dir=".length);
    }
  }

  return opts;
}

async function main() {
  const opts = parseArgs(process.argv.slice(2));
  dotenv.config({ path: opts.envPath, override: true });
  if (!process.env.SKIP_ENV_VALIDATION) {
    process.env.SKIP_ENV_VALIDATION = "true";
  }

  const materialsRoot = path.resolve(opts.materialsRoot);

  if (!opts.upsertOnly) {
    const { compileMaterialsDirectory } = await import(
      "../src/lib/materials/compiler"
    );
    console.log(`[SYNC] Quet va bien soan tai lieu tai: ${materialsRoot}`);
    const compileResult = await compileMaterialsDirectory({
      materialsRoot,
      subjectFilter: opts.subjectFilter,
      useAi: opts.useAi,
      verifySqlSandbox: opts.verifySqlSandbox,
      force: opts.force,
    });
    console.log(
      `[COMPILE_DONE] subjects=${compileResult.subjectsScanned}, compiled=${compileResult.filesCompiled}, cached=${compileResult.filesSkippedFromCache}, chunks=${compileResult.totalChunks}, items=${compileResult.totalItems}`
    );
    for (const warn of compileResult.warnings) {
      console.warn(`[COMPILE_WARN] ${warn}`);
    }
  }

  if (opts.compileOnly) {
    if (!opts.upsertOnly) {
      const { sandboxPool } = await import("../src/lib/db/sandbox-pool");
      await sandboxPool.end().catch(() => undefined);
    }
    return;
  }

  const [{ appPool }, { ensureSharedCatalogSchema, upsertCompiledCatalogFromDisk }] =
    await Promise.all([
      import("../src/lib/db"),
      import("../src/lib/catalog/bootstrap"),
    ]);

  try {
    await ensureSharedCatalogSchema(appPool);
    const summary = await upsertCompiledCatalogFromDisk({
      materialsRoot,
      subjectFilter: opts.subjectFilter,
      skipEmbeddings: opts.skipEmbeddings,
    });
    console.log(
      `[UPSERT_DONE] subjects=${summary.subjectsUpserted}, documents=${summary.docsUpserted}, chunks=${summary.chunksUpserted}, study_items=${summary.itemsUpserted}, duplicates_skipped=${summary.duplicatesSkipped}`
    );
  } finally {
    const cleanupTasks: Array<Promise<unknown>> = [appPool.end()];
    if (!opts.upsertOnly) {
      const { sandboxPool } = await import("../src/lib/db/sandbox-pool");
      cleanupTasks.push(sandboxPool.end());
    }
    await Promise.allSettled(cleanupTasks);
  }
}

main().catch((error) => {
  console.error("[MATERIALS_SYNC_ERROR]", error);
  process.exitCode = 1;
});
