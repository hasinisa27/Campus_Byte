-- Phase 4: allow small uploaded menu images to be stored as data URLs.
-- Run once against the existing collegecanteen database before uploading food images.
ALTER TABLE food_items MODIFY COLUMN image LONGTEXT NULL;
