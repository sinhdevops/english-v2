"use server";

import { z } from "zod";
import { createClient, getCurrentUserId } from "@/lib/supabase/server";
import { AppError, toResultAsync, type Result } from "@/lib/errors";
import { vnDateString } from "@/lib/datetime";
import {
  DEFAULT_EASE,
  reviewFlashcard as computeNextReview,
  type ReviewRating,
} from "@/features/flashcards/sm2";

export interface DueFlashcard {
  id: string;
  front: string;
  back: string;
  ease: number;
  intervalDays: number;
  dueDate: string;
}

/** Flashcards whose SRS due_date has arrived, oldest-due first. Two queries (not a nested
 * Postgrest filter) to keep the due-date filter unambiguous without a live DB to verify against. */
export async function getDueFlashcards(): Promise<Result<DueFlashcard[]>> {
  return toResultAsync(async () => {
    const supabase = await createClient();
    const userId = getCurrentUserId();
    const today = vnDateString(new Date());

    const { data: reviews, error: reviewsError } = await supabase
      .from("user_flashcard_reviews")
      .select("flashcard_id, ease, interval_days, due_date")
      .eq("user_id", userId)
      .lte("due_date", today)
      .order("due_date", { ascending: true });
    if (reviewsError) throw new AppError("DB_ERROR", reviewsError.message);
    if (!reviews || reviews.length === 0) return [];

    const ids = reviews.map((review) => review.flashcard_id);
    const { data: cards, error: cardsError } = await supabase
      .from("flashcards")
      .select("id, front, back")
      .in("id", ids);
    if (cardsError) throw new AppError("DB_ERROR", cardsError.message);

    const cardById = new Map((cards ?? []).map((card) => [card.id, card]));
    return reviews.flatMap((review): DueFlashcard[] => {
      const card = cardById.get(review.flashcard_id);
      if (!card) return [];
      return [
        {
          id: card.id,
          front: card.front,
          back: card.back,
          ease: review.ease,
          intervalDays: review.interval_days,
          dueDate: review.due_date,
        },
      ];
    });
  });
}

const ReviewRatingSchema = z.enum(["again", "hard", "good", "easy"]);

export interface ReviewFlashcardResult {
  ease: number;
  intervalDays: number;
  dueDate: string;
}

export async function reviewFlashcard(
  id: string,
  rating: ReviewRating,
): Promise<Result<ReviewFlashcardResult>> {
  return toResultAsync(async () => {
    const flashcardId = z.string().min(1).parse(id);
    const parsedRating = ReviewRatingSchema.parse(rating);
    const supabase = await createClient();
    const userId = getCurrentUserId();

    const { data: existing, error: fetchError } = await supabase
      .from("user_flashcard_reviews")
      .select("ease, interval_days")
      .eq("flashcard_id", flashcardId)
      .eq("user_id", userId)
      .maybeSingle();
    if (fetchError) throw new AppError("DB_ERROR", fetchError.message);

    const currentEase = existing?.ease ?? DEFAULT_EASE;
    const currentInterval = existing?.interval_days ?? 0;
    const next = computeNextReview(currentEase, currentInterval, parsedRating);
    const dueDate = next.dueDate.toISOString().slice(0, 10);

    const { error: upsertError } = await supabase.from("user_flashcard_reviews").upsert(
      {
        flashcard_id: flashcardId,
        user_id: userId,
        ease: next.ease,
        interval_days: next.interval,
        due_date: dueDate,
        last_result: parsedRating,
      },
      { onConflict: "flashcard_id" },
    );
    if (upsertError) throw new AppError("DB_ERROR", upsertError.message);

    return { ease: next.ease, intervalDays: next.interval, dueDate };
  });
}

const CreateFlashcardInputSchema = z.object({
  front: z.string().min(1),
  back: z.string().min(1),
  vocabId: z.string().uuid().optional(),
  source: z.enum(["lesson", "mistake", "manual"]).default("manual"),
});
export type CreateFlashcardInput = z.infer<typeof CreateFlashcardInputSchema>;

export interface CreatedFlashcard {
  id: string;
}

/** Creates the card and an initial due-today SRS review row, so it shows up in getDueFlashcards() immediately. */
export async function createFlashcard(
  data: CreateFlashcardInput,
): Promise<Result<CreatedFlashcard>> {
  return toResultAsync(async () => {
    const input = CreateFlashcardInputSchema.parse(data);
    const supabase = await createClient();
    const userId = getCurrentUserId();

    const { data: card, error: cardError } = await supabase
      .from("flashcards")
      .insert({
        user_id: userId,
        vocab_id: input.vocabId ?? null,
        front: input.front,
        back: input.back,
        source: input.source,
      })
      .select("id")
      .single();
    if (cardError) throw new AppError("DB_ERROR", cardError.message);

    const { error: reviewError } = await supabase.from("user_flashcard_reviews").insert({
      flashcard_id: card.id,
      user_id: userId,
      ease: DEFAULT_EASE,
      interval_days: 0,
      due_date: vnDateString(new Date()),
    });
    if (reviewError) throw new AppError("DB_ERROR", reviewError.message);

    return { id: card.id };
  });
}
