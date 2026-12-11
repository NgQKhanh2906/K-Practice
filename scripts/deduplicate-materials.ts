import fs from "node:fs/promises";
import path from "node:path";
import {
  deduplicateStudyItems,
  type DedupCandidate,
} from "../src/lib/dedup/study-item-dedup";
import {
  COMPILED_DIR_NAME,
  type CompiledDocumentArtifact,
  type CompiledStudyItem,
  type SubjectCompiledManifest,
} from "../src/lib/materials/compiled-types";

interface CliOptions {
  apply: boolean;
  materialsRoot: string;
  subjectFilter?: string;
}

function parseArgs(argv: string[]): CliOptions {
  const opts: CliOptions = {
    apply: false,
    materialsRoot: "materials",
  };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === "--apply") opts.apply = true;
    else if (arg === "--dry-run") opts.apply = false;
    else if (arg === "--dir" && argv[i + 1]) opts.materialsRoot = argv[++i];
    else if (arg === "--subject" && argv[i + 1]) opts.subjectFilter = argv[++i];
  }
  return opts;
}

interface ArtifactItemMeta {
  relPath: string;
  artifactPath: string;
  item: CompiledStudyItem;
}

async function main() {
  const opts = parseArgs(process.argv.slice(2));
  const compiledRoot = path.resolve(opts.materialsRoot, COMPILED_DIR_NAME);

  const entries = await fs.readdir(compiledRoot, { withFileTypes: true });
  let grandInput = 0;
  let grandKept = 0;
  let grandRemoved = 0;

  console.log(
    `[MATERIALS_DEDUP] Chế độ: ${opts.apply ? "APPLY (Ghi đè artifact đã lọc trùng)" : "DRY-RUN (Chỉ thống kê, không ghi file)"}`
  );

  for (const entry of entries) {
    if (!entry.isDirectory()) continue;
    const subjectDir = path.join(compiledRoot, entry.name);
    const manifestPath = path.join(subjectDir, "manifest.json");

    let manifest: SubjectCompiledManifest;
    try {
      manifest = JSON.parse(
        await fs.readFile(manifestPath, "utf8")
      ) as SubjectCompiledManifest;
    } catch {
      continue;
    }

    if (
      opts.subjectFilter &&
      manifest.subject_slug !== opts.subjectFilter &&
      manifest.subject_name.toLowerCase() !== opts.subjectFilter.toLowerCase()
    ) {
      continue;
    }

    const artifactMap = new Map<
      string,
      { artifactPath: string; artifact: CompiledDocumentArtifact }
    >();
    const candidates: Array<DedupCandidate<ArtifactItemMeta>> = [];

    for (const [relPath, fileEntry] of Object.entries(manifest.files)) {
      const artifactPath = path.join(subjectDir, fileEntry.artifact_file);
      let artifact: CompiledDocumentArtifact;
      try {
        artifact = JSON.parse(
          await fs.readFile(artifactPath, "utf8")
        ) as CompiledDocumentArtifact;
      } catch {
        continue;
      }
      artifactMap.set(relPath, { artifactPath, artifact });

      for (const item of artifact.items) {
        candidates.push({
          id: item.external_key,
          itemType: item.item_type,
          contentJson: item.content_json,
          isVerified: true,
          isSystem: true,
          confidenceScore: item.confidence_score,
          meta: {
            relPath,
            artifactPath,
            item,
          },
        });
      }
    }

    const result = deduplicateStudyItems(candidates);
    grandInput += result.stats.inputCount;
    grandKept += result.stats.keptCount;
    grandRemoved += result.stats.removedCount;

    console.log(
      `- Môn "${manifest.subject_name}" (${manifest.subject_slug}): tổng=${result.stats.inputCount}, giữ=${result.stats.keptCount}, trùng_loại=${result.stats.removedCount} [MCQ -${result.stats.byType.mcq.removed}, Essay -${result.stats.byType.essay.removed}, SQL -${result.stats.byType.sql.removed}]`
    );

    if (opts.apply && result.stats.removedCount > 0) {
      // Rebuild per-file items preserving only kept winners (with merged metadata)
      const keptByRelPath = new Map<string, CompiledStudyItem[]>();
      for (const relPath of artifactMap.keys()) {
        keptByRelPath.set(relPath, []);
      }

      for (const keptCandidate of result.kept) {
        const meta = keptCandidate.meta!;
        const list = keptByRelPath.get(meta.relPath);
        if (!list) continue;
        list.push({
          ...meta.item,
          content_json: keptCandidate.contentJson,
        });
      }

      for (const [relPath, { artifactPath, artifact }] of artifactMap.entries()) {
        const nextItems = keptByRelPath.get(relPath) ?? [];
        if (nextItems.length !== artifact.items.length) {
          artifact.items = nextItems;
          await fs.writeFile(
            artifactPath,
            JSON.stringify(artifact, null, 2),
            "utf8"
          );
        }
        if (manifest.files[relPath]) {
          manifest.files[relPath].items_count = nextItems.length;
        }
      }

      manifest.updated_at = new Date().toISOString();
      await fs.writeFile(
        manifestPath,
        JSON.stringify(manifest, null, 2),
        "utf8"
      );
    }
  }

  console.log(
    `[MATERIALS_DEDUP_SUMMARY] Tổng đầu vào=${grandInput} | Giữ lại=${grandKept} | Trùng lặp phát hiện=${grandRemoved}`
  );
}

main().catch((err) => {
  console.error("[MATERIALS_DEDUP_ERROR]", err);
  process.exitCode = 1;
});
