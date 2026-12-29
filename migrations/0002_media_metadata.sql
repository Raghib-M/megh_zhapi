-- MeghJhanpi Phase 4 additive schema migration:
-- Adds compact validated WebP/JPEG thumbnail data URL and dominant hex color for fast galleries & Viewer tinting.
ALTER TABLE files ADD COLUMN thumb_data_url TEXT;
ALTER TABLE files ADD COLUMN dominant_color TEXT;
