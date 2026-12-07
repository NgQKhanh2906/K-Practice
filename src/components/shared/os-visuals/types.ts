import { z } from "zod";

export const ganttSegmentSchema = z.object({
  label: z.string().min(1),
  start: z.number().min(0),
  end: z.number().min(0),
  tone: z.enum(["primary", "sky", "meadow", "sun", "coral", "muted"]).optional(),
});

export const ganttSummaryRowSchema = z.object({
  process: z.string().min(1),
  arrival: z.number().optional(),
  burst: z.number(),
  waiting: z.number(),
  turnaround: z.number().optional(),
});

export const ganttVisualSchema = z.object({
  type: z.literal("gantt"),
  title: z.string().min(1),
  subtitle: z.string().optional(),
  segments: z.array(ganttSegmentSchema).min(1),
  summary: z.array(ganttSummaryRowSchema).optional(),
  formula: z.string().optional(),
});

export const pageReplacementStepSchema = z.object({
  ref: z.string().min(1),
  frames: z.array(z.string().nullable()),
  fault: z.boolean(),
  replaced: z.string().nullable().optional(),
});

export const pageReplacementVisualSchema = z.object({
  type: z.literal("page_replacement"),
  title: z.string().min(1),
  algorithm: z.string().min(1),
  framesCount: z.number().int().min(1).max(10),
  referenceString: z.array(z.string().min(1)).min(1),
  steps: z.array(pageReplacementStepSchema).min(1),
  totalFaults: z.number().int().min(0),
  note: z.string().optional(),
});

export const addressFieldSchema = z.object({
  name: z.string().min(1),
  detail: z.string().optional(),
});

export const addressStepSchema = z.object({
  title: z.string().min(1),
  subtitle: z.string().optional(),
  highlight: z.boolean().optional(),
});

export const addressTranslationVisualSchema = z.object({
  type: z.literal("address_translation"),
  title: z.string().min(1),
  mode: z.string().min(1),
  logicalFields: z.array(addressFieldSchema).min(1),
  steps: z.array(addressStepSchema).min(1),
  lookupTable: z
    .object({
      title: z.string().min(1),
      columns: z.array(z.string().min(1)).min(1),
      rows: z.array(z.array(z.string())),
    })
    .optional(),
  physicalFields: z.array(addressFieldSchema).min(1),
  trapCondition: z.string().optional(),
});

export const memoryBlockSchema = z.object({
  label: z.string().min(1),
  size: z.number().positive(),
  sizeLabel: z.string().optional(),
  kind: z.enum(["os", "process", "free", "internal_frag", "external_frag"]),
});

export const buddyNodeSchema = z.object({
  label: z.string().min(1),
  sizeLabel: z.string().min(1),
  status: z.enum(["split", "allocated", "free"]),
  process: z.string().optional(),
});

export const memoryLayoutVisualSchema = z.object({
  type: z.literal("memory_layout"),
  title: z.string().min(1),
  layout: z.enum(["partitions", "buddy"]),
  totalSizeLabel: z.string().optional(),
  blocks: z.array(memoryBlockSchema).optional(),
  buddyLevels: z.array(z.array(buddyNodeSchema)).optional(),
  note: z.string().optional(),
});

export const fileDirectoryEntrySchema = z.object({
  name: z.string().min(1),
  detail: z.string().min(1),
});

export const fileBlockSchema = z.object({
  id: z.number().int().min(0),
  state: z.enum(["free", "file_a", "file_b", "file_c", "index"]),
  label: z.string().optional(),
  next: z.number().int().nullable().optional(),
  pointers: z.array(z.number().int()).optional(),
});

export const fileAllocationVisualSchema = z.object({
  type: z.literal("file_allocation"),
  title: z.string().min(1),
  method: z.enum(["contiguous", "linked", "fat", "indexed"]),
  directoryEntries: z.array(fileDirectoryEntrySchema).optional(),
  blocks: z.array(fileBlockSchema).min(1),
  note: z.string().optional(),
});

export const osVisualSpecSchema = z.discriminatedUnion("type", [
  ganttVisualSchema,
  pageReplacementVisualSchema,
  addressTranslationVisualSchema,
  memoryLayoutVisualSchema,
  fileAllocationVisualSchema,
]);

export type OsVisualSpec = z.infer<typeof osVisualSpecSchema>;
export type GanttVisualSpec = z.infer<typeof ganttVisualSchema>;
export type PageReplacementVisualSpec = z.infer<typeof pageReplacementVisualSchema>;
export type AddressTranslationVisualSpec = z.infer<typeof addressTranslationVisualSchema>;
export type MemoryLayoutVisualSpec = z.infer<typeof memoryLayoutVisualSchema>;
export type FileAllocationVisualSpec = z.infer<typeof fileAllocationVisualSchema>;

export function parseOsVisualSpec(
  raw: string
): { ok: true; data: OsVisualSpec } | { ok: false; error: string } {
  try {
    const parsedJson: unknown = JSON.parse(raw);
    const result = osVisualSpecSchema.safeParse(parsedJson);
    if (!result.success) {
      return {
        ok: false,
        error: result.error.issues[0]?.message ?? "Dữ liệu sơ đồ OS không hợp lệ.",
      };
    }
    return { ok: true, data: result.data };
  } catch (error) {
    return {
      ok: false,
      error: error instanceof Error ? error.message : "JSON sơ đồ OS không hợp lệ.",
    };
  }
}
