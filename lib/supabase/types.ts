/**
 * Database types for the SKEW schema.
 *
 * Hand-written to mirror `supabase/schema.sql` column for column — the Supabase
 * CLI is not installed, so these cannot be generated. The two files must be
 * updated together (AGENTS.md §7): a column added there is a field added here.
 *
 * `Relationships` is left empty on every table. Populating it only helps
 * supabase-js infer the shape of embedded selects; the queries in
 * `lib/supabase/queries/` declare their joined row types explicitly instead, so
 * the metadata would be duplication with a chance of drifting out of date.
 */

export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[];

/** `article_analyses.sentiment_label`. */
export type SentimentLabel = "positive" | "neutral" | "negative";

/** `article_analyses.bias_label` — AI-estimated framing (AGENTS.md §19). */
export type BiasLabel = "left" | "center" | "right" | "mixed" | "unclear";

/** `logs.level`. */
export type LogLevel = "debug" | "info" | "warn" | "error";

/** `logs.stage` — the pipeline that emitted the entry. */
export type LogStage = "scrape" | "analyze" | "schedule" | "cron";

export interface Database {
  public: {
    Tables: {
      sources: {
        Row: {
          id: string;
          name: string;
          listing_url: string;
          parser_strategy: string | null;
          active: boolean;
          logo_url: string | null;
          created_at: string;
        };
        Insert: {
          id?: string;
          name: string;
          listing_url: string;
          parser_strategy?: string | null;
          active?: boolean;
          logo_url?: string | null;
          created_at?: string;
        };
        Update: {
          id?: string;
          name?: string;
          listing_url?: string;
          parser_strategy?: string | null;
          active?: boolean;
          logo_url?: string | null;
          created_at?: string;
        };
        Relationships: [];
      };
      articles: {
        Row: {
          id: string;
          source_id: string;
          url: string;
          canonical_url: string | null;
          title: string;
          image_url: string;
          published_at: string;
          raw_text: string;
          scraped_at: string;
          analyzed_at: string | null;
          created_at: string;
        };
        Insert: {
          id?: string;
          source_id: string;
          url: string;
          canonical_url?: string | null;
          title: string;
          image_url: string;
          published_at: string;
          raw_text: string;
          scraped_at?: string;
          analyzed_at?: string | null;
          created_at?: string;
        };
        Update: {
          id?: string;
          source_id?: string;
          url?: string;
          canonical_url?: string | null;
          title?: string;
          image_url?: string;
          published_at?: string;
          raw_text?: string;
          scraped_at?: string;
          analyzed_at?: string | null;
          created_at?: string;
        };
        Relationships: [];
      };
      article_analyses: {
        Row: {
          id: string;
          article_id: string;
          summary: string;
          sentiment_score: number;
          sentiment_label: SentimentLabel;
          bias_score: number;
          bias_label: BiasLabel;
          left_percentage: number;
          center_percentage: number;
          right_percentage: number;
          confidence: number;
          framing_notes: string;
          loaded_terms: string[];
          disclaimer: string;
          model: string;
          created_at: string;
        };
        Insert: {
          id?: string;
          article_id: string;
          summary: string;
          sentiment_score: number;
          sentiment_label: SentimentLabel;
          bias_score: number;
          bias_label: BiasLabel;
          left_percentage: number;
          center_percentage: number;
          right_percentage: number;
          confidence: number;
          framing_notes: string;
          loaded_terms?: string[];
          disclaimer: string;
          model: string;
          created_at?: string;
        };
        Update: {
          id?: string;
          article_id?: string;
          summary?: string;
          sentiment_score?: number;
          sentiment_label?: SentimentLabel;
          bias_score?: number;
          bias_label?: BiasLabel;
          left_percentage?: number;
          center_percentage?: number;
          right_percentage?: number;
          confidence?: number;
          framing_notes?: string;
          loaded_terms?: string[];
          disclaimer?: string;
          model?: string;
          created_at?: string;
        };
        Relationships: [];
      };
      logs: {
        Row: {
          id: string;
          level: LogLevel;
          stage: string;
          event: string;
          message: string | null;
          context: Json | null;
          source_id: string | null;
          article_id: string | null;
          created_at: string;
        };
        Insert: {
          id?: string;
          level?: LogLevel;
          stage: string;
          event: string;
          message?: string | null;
          context?: Json | null;
          source_id?: string | null;
          article_id?: string | null;
          created_at?: string;
        };
        Update: {
          id?: string;
          level?: LogLevel;
          stage?: string;
          event?: string;
          message?: string | null;
          context?: Json | null;
          source_id?: string | null;
          article_id?: string | null;
          created_at?: string;
        };
        Relationships: [];
      };
      oxylabs_schedules: {
        Row: {
          id: string;
          /** Oxylabs 64-bit id, stored as text (AGENTS.md §18). */
          schedule_id: string;
          source_id: string;
          cron: string;
          active: boolean;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          schedule_id: string;
          source_id: string;
          cron: string;
          active?: boolean;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          schedule_id?: string;
          source_id?: string;
          cron?: string;
          active?: boolean;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      oxylabs_schedule_runs: {
        Row: {
          id: string;
          /** Oxylabs 64-bit ids, stored as text (AGENTS.md §18). */
          schedule_id: string;
          run_id: string;
          job_id: string | null;
          result_status: string | null;
          processed: boolean;
          created_at: string;
        };
        Insert: {
          id?: string;
          schedule_id: string;
          run_id: string;
          job_id?: string | null;
          result_status?: string | null;
          processed?: boolean;
          created_at?: string;
        };
        Update: {
          id?: string;
          schedule_id?: string;
          run_id?: string;
          job_id?: string | null;
          result_status?: string | null;
          processed?: boolean;
          created_at?: string;
        };
        Relationships: [];
      };
    };
    Views: Record<string, never>;
    Functions: Record<string, never>;
    Enums: Record<string, never>;
    CompositeTypes: Record<string, never>;
  };
}

type Tables = Database["public"]["Tables"];

export type Source = Tables["sources"]["Row"];
export type SourceInsert = Tables["sources"]["Insert"];

export type Article = Tables["articles"]["Row"];
export type ArticleInsert = Tables["articles"]["Insert"];

export type ArticleAnalysis = Tables["article_analyses"]["Row"];
export type ArticleAnalysisInsert = Tables["article_analyses"]["Insert"];

export type Log = Tables["logs"]["Row"];
export type LogInsert = Tables["logs"]["Insert"];

export type OxylabsSchedule = Tables["oxylabs_schedules"]["Row"];
export type OxylabsScheduleInsert = Tables["oxylabs_schedules"]["Insert"];

export type OxylabsScheduleRun = Tables["oxylabs_schedule_runs"]["Row"];
export type OxylabsScheduleRunInsert = Tables["oxylabs_schedule_runs"]["Insert"];
