// Hand-authored to match supabase/migrations/0001_init.sql + 0002_storage.sql.
// Once `supabase link` is run against a live project, replace this file with
// the output of `pnpm db:types` (structurally the same shape) — do not
// hand-edit after that point.

export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[];

interface Table<Row, Insert, Update = Partial<Insert>> {
  Row: Row;
  Insert: Insert;
  Update: Update;
  Relationships: [];
}

export interface Database {
  public: {
    Tables: {
      levels: Table<
        { id: number; name: string; description: string; order_num: number; unlock_criteria: Json },
        { id: number; name: string; description: string; order_num: number; unlock_criteria?: Json }
      >;
      lessons: Table<
        {
          id: string;
          level_id: number;
          day_number: number;
          title: string;
          type: string;
          content: Json;
        },
        {
          id: string;
          level_id: number;
          day_number: number;
          title: string;
          type?: string;
          content: Json;
        }
      >;
      vocabularies: Table<
        {
          id: string;
          word: string;
          ipa: string;
          meaning_vi: string;
          meaning_en: string;
          collocations: Json;
          example: string;
          audio_url: string | null;
          tags: string[];
          level_id: number | null;
        },
        {
          id?: string;
          word: string;
          ipa: string;
          meaning_vi: string;
          meaning_en: string;
          collocations?: Json;
          example: string;
          audio_url?: string | null;
          tags?: string[];
          level_id?: number | null;
        }
      >;
      grammar_points: Table<
        {
          id: string;
          title: string;
          level_id: number | null;
          explanation_md: string;
          examples: Json;
          common_mistakes: Json;
        },
        {
          id?: string;
          title: string;
          level_id?: number | null;
          explanation_md: string;
          examples?: Json;
          common_mistakes?: Json;
        }
      >;
      exercises: Table<
        {
          id: string;
          lesson_id: string;
          type: string;
          question: Json;
          answer: Json;
          skill: string;
        },
        { id: string; lesson_id: string; type: string; question: Json; answer: Json; skill: string }
      >;
      user_profiles: Table<
        {
          user_id: string;
          display_name: string | null;
          current_level: number;
          current_day: number;
          daily_goal_minutes: number;
          placement_result: Json | null;
        },
        {
          user_id: string;
          display_name?: string | null;
          current_level?: number;
          current_day?: number;
          daily_goal_minutes?: number;
          placement_result?: Json | null;
        }
      >;
      user_exercise_results: Table<
        {
          id: string;
          user_id: string;
          exercise_id: string;
          is_correct: boolean;
          user_answer: Json;
          wrong_reason: string | null;
          created_at: string;
        },
        {
          id?: string;
          user_id: string;
          exercise_id: string;
          is_correct: boolean;
          user_answer: Json;
          wrong_reason?: string | null;
          created_at?: string;
        }
      >;
      flashcards: Table<
        {
          id: string;
          user_id: string;
          vocab_id: string | null;
          front: string;
          back: string;
          source: string;
          created_at: string;
        },
        {
          id?: string;
          user_id: string;
          vocab_id?: string | null;
          front: string;
          back: string;
          source: string;
          created_at?: string;
        }
      >;
      user_flashcard_reviews: Table<
        {
          flashcard_id: string;
          user_id: string;
          ease: number;
          interval_days: number;
          due_date: string;
          last_result: string | null;
        },
        {
          flashcard_id: string;
          user_id: string;
          ease?: number;
          interval_days?: number;
          due_date?: string;
          last_result?: string | null;
        }
      >;
      speaking_attempts: Table<
        {
          id: string;
          user_id: string;
          prompt_id: string | null;
          prompt_text: string;
          audio_url: string | null;
          transcript: string | null;
          ai_feedback: Json | null;
          self_rating: number | null;
          created_at: string;
        },
        {
          id?: string;
          user_id: string;
          prompt_id?: string | null;
          prompt_text: string;
          audio_url?: string | null;
          transcript?: string | null;
          ai_feedback?: Json | null;
          self_rating?: number | null;
          created_at?: string;
        }
      >;
      writing_submissions: Table<
        {
          id: string;
          user_id: string;
          task_type: string;
          prompt: string;
          content: string;
          revised_content: string | null;
          ai_feedback: Json | null;
          word_count: number;
          created_at: string;
        },
        {
          id?: string;
          user_id: string;
          task_type: string;
          prompt: string;
          content: string;
          revised_content?: string | null;
          ai_feedback?: Json | null;
          word_count: number;
          created_at?: string;
        }
      >;
      practice_sessions: Table<
        {
          id: string;
          user_id: string;
          skill: string;
          material_id: string | null;
          score: number;
          total: number;
          detail: Json | null;
          duration_sec: number | null;
          created_at: string;
        },
        {
          id?: string;
          user_id: string;
          skill: string;
          material_id?: string | null;
          score: number;
          total: number;
          detail?: Json | null;
          duration_sec?: number | null;
          created_at?: string;
        }
      >;
      mistake_notes: Table<
        {
          id: string;
          user_id: string;
          skill: string;
          wrong: string;
          correct: string;
          reason: string | null;
          source_ref: Json | null;
          times_reviewed: number;
          times_correct_streak: number;
          resolved: boolean;
          created_at: string;
        },
        {
          id?: string;
          user_id: string;
          skill: string;
          wrong: string;
          correct: string;
          reason?: string | null;
          source_ref?: Json | null;
          times_reviewed?: number;
          times_correct_streak?: number;
          resolved?: boolean;
          created_at?: string;
        }
      >;
      streaks: Table<
        { user_id: string; current: number; longest: number; last_active_date: string | null },
        { user_id: string; current?: number; longest?: number; last_active_date?: string | null }
      >;
      progress_logs: Table<
        {
          id: string;
          user_id: string;
          event: string;
          value: number | null;
          meta: Json | null;
          created_at: string;
        },
        {
          id?: string;
          user_id: string;
          event: string;
          value?: number | null;
          meta?: Json | null;
          created_at?: string;
        }
      >;
      ai_feedback_logs: Table<
        {
          id: string;
          user_id: string;
          kind: string;
          input_hash: string;
          input: string;
          output: Json;
          tokens: number | null;
          created_at: string;
        },
        {
          id?: string;
          user_id: string;
          kind: string;
          input_hash: string;
          input: string;
          output: Json;
          tokens?: number | null;
          created_at?: string;
        }
      >;
    };
    Views: Record<string, never>;
    Functions: Record<string, never>;
    Enums: Record<string, never>;
    CompositeTypes: Record<string, never>;
  };
}
