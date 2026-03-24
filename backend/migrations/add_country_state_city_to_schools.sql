-- Adds world location fields for schools overview/map accuracy
-- Stored as human-readable names to keep the UI simple.

ALTER TABLE `schools`
  ADD COLUMN `country` VARCHAR(120) NULL DEFAULT NULL AFTER `address`,
  ADD COLUMN `state` VARCHAR(120) NULL DEFAULT NULL,
  ADD COLUMN `city` VARCHAR(120) NULL DEFAULT NULL;

