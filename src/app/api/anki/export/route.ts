import { and, asc, eq, gte, inArray } from "drizzle-orm";
import { AppError, handleApiError, ok } from "@/lib/api-response";
import {
  type AnkiFormattedCard,
  formatStudyItemForAnki,
} from "@/lib/anki/apkg-builder";
import { ankiExportRequestSchema } from "@/lib/anki/backup-schema";
import { requireSession } from "@/lib/auth/session";
import { appDb } from "@/lib/db";
import { fsrsCards, studyItems, subjects } from "@/lib/db/schema";

export async function POST(request: Request) {
  try {
    const session = await requireSession();
    const userId = session.user.id;
    const rawBody: unknown = await request.json().catch(() => ({}));
    const parsed = ankiExportRequestSchema.parse(rawBody);

    let deckName = "K-Practice";

    if (parsed.subject_id) {
      const subjectRows = await appDb
        .select({ id: subjects.id, name: subjects.name })
        .from(subjects)
        .where(
          and(eq(subjects.id, parsed.subject_id), eq(subjects.userId, userId))
        )
        .limit(1);

      if (!subjectRows[0]) {
        throw new AppError("NOT_FOUND", "Không tìm thấy môn học.", 404);
      }
      deckName = `K-Practice::${subjectRows[0].name}`;
    }

    const conditions = [
      eq(studyItems.userId, userId),
      eq(studyItems.isVerified, true),
    ];

    if (parsed.subject_id) {
      conditions.push(eq(studyItems.subjectId, parsed.subject_id));
    }

    if (parsed.item_types && parsed.item_types.length > 0) {
      conditions.push(inArray(studyItems.itemType, parsed.item_types));
    }

    if (parsed.taxonomy_tag) {
      conditions.push(eq(studyItems.taxonomyTag, parsed.taxonomy_tag));
    }

    if (parsed.only_weak) {
      conditions.push(gte(fsrsCards.lapses, 1));
    }

    const rows = await appDb
      .select({
        id: studyItems.id,
        itemType: studyItems.itemType,
        topicTag: studyItems.topicTag,
        taxonomyTag: studyItems.taxonomyTag,
        contentJson: studyItems.contentJson,
        subjectName: subjects.name,
        lapses: fsrsCards.lapses,
      })
      .from(studyItems)
      .innerJoin(
        subjects,
        and(eq(studyItems.subjectId, subjects.id), eq(subjects.userId, userId))
      )
      .leftJoin(
        fsrsCards,
        and(
          eq(fsrsCards.studyItemId, studyItems.id),
          eq(fsrsCards.userId, userId)
        )
      )
      .where(and(...conditions))
      .orderBy(asc(subjects.name), asc(studyItems.createdAt));

    const cards: AnkiFormattedCard[] = rows.map((row) =>
      formatStudyItemForAnki(
        {
          id: row.id,
          itemType: row.itemType,
          topicTag: row.topicTag,
          taxonomyTag: row.taxonomyTag,
          contentJson: row.contentJson,
          lapses: row.lapses ?? 0,
        },
        row.subjectName
      )
    );

    return ok({
      deck_name: deckName,
      total_cards: cards.length,
      cards,
    });
  } catch (error) {
    return handleApiError(error);
  }
}
