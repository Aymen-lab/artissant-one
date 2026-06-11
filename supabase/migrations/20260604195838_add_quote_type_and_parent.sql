-- Migration: add quote_type and parent_quote_id to public.quotes
--
-- quote_type tracks whether a quote is an original, amendment, or duplicate.
-- parent_quote_id links an amendment/duplicate back to its source quote.

-- 1. Add parent_quote_id (self-referencing FK, nullable, ON DELETE SET NULL)
ALTER TABLE public.quotes
  ADD COLUMN IF NOT EXISTS parent_quote_id uuid
    REFERENCES public.quotes(id)
    ON DELETE SET NULL;

-- 2. Add quote_type with a CHECK constraint for allowed values
ALTER TABLE public.quotes
  ADD COLUMN IF NOT EXISTS quote_type text
    NOT NULL
    DEFAULT 'initial'
    CONSTRAINT quotes_quote_type_check
      CHECK (quote_type IN ('initial', 'amendment', 'duplicate'));

-- 3. Backfill: all existing rows are 'initial' (the DEFAULT already handles
--    future rows; this UPDATE covers any rows inserted before the DEFAULT
--    was in place, which is theoretically none, but is safe to run anyway).
UPDATE public.quotes
  SET quote_type = 'initial'
  WHERE quote_type IS NULL OR quote_type NOT IN ('initial', 'amendment', 'duplicate');

-- 4. Index for fast lookup of child quotes by parent
CREATE INDEX IF NOT EXISTS quotes_parent_quote_id_idx
  ON public.quotes(parent_quote_id)
  WHERE parent_quote_id IS NOT NULL;
