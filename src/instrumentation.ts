export async function register() {
  if (
    process.env.NEXT_RUNTIME === "nodejs" &&
    process.env.NEXT_PHASE !== "phase-production-build"
  ) {
    const { ensureSharedCatalogReady } = await import(
      "@/lib/catalog/bootstrap"
    );
    await ensureSharedCatalogReady().catch((error) => {
      console.error("[INSTRUMENTATION_CATALOG_INIT_ERROR]", error);
    });
  }
}
