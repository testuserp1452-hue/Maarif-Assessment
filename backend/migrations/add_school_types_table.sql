-- Migration: Replace school_type enum with school_types lookup table
-- Allows adding new school types from the UI (like Region).

-- Step 1: Create school_types table
CREATE TABLE IF NOT EXISTS `school_types` (
  `id` int NOT NULL AUTO_INCREMENT,
  `name` varchar(100) COLLATE utf8mb4_general_ci NOT NULL,
  `created_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `school_type_name_unique` (`name`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

-- Step 2: Insert existing enum values
INSERT IGNORE INTO `school_types` (`name`) VALUES
  ('National & International'),
  ('National'),
  ('International');

-- Step 3: Add new column to schools
ALTER TABLE `schools` ADD COLUMN `school_type_id` int NULL DEFAULT NULL AFTER `contact_phone`;

-- Step 4: Backfill school_type_id from current school_type enum
UPDATE `schools` s
INNER JOIN `school_types` st ON st.name = s.school_type
SET s.school_type_id = st.id
WHERE s.school_type IS NOT NULL;

-- Step 5: Drop old enum column
ALTER TABLE `schools` DROP COLUMN `school_type`;

-- Step 6: Optional: add index for lookups (FK optional; InnoDB supports it)
ALTER TABLE `schools` ADD KEY `idx_schools_school_type_id` (`school_type_id`);
