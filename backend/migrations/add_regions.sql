-- Migration: Add regions table and school_regions junction table
-- This migration adds support for regions that can be assigned to schools

-- Step 1: Create regions table
CREATE TABLE IF NOT EXISTS `regions` (
  `id` int NOT NULL AUTO_INCREMENT,
  `name` varchar(100) COLLATE utf8mb4_general_ci NOT NULL,
  `code` varchar(20) COLLATE utf8mb4_general_ci DEFAULT NULL COMMENT 'Optional region code/abbreviation',
  `description` text COLLATE utf8mb4_general_ci COMMENT 'Optional description of the region',
  `created_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `region_name_unique` (`name`),
  KEY `idx_regions_code` (`code`)
) ENGINE=MyISAM DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

-- Step 2: Create school_regions junction table (many-to-many relationship)
CREATE TABLE IF NOT EXISTS `school_regions` (
  `id` int NOT NULL AUTO_INCREMENT,
  `school_id` int NOT NULL,
  `region_id` int NOT NULL,
  `created_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `school_region_unique` (`school_id`,`region_id`),
  KEY `idx_school_regions_school` (`school_id`),
  KEY `idx_school_regions_region` (`region_id`),
  CONSTRAINT `fk_school_regions_school` FOREIGN KEY (`school_id`) REFERENCES `schools` (`id`) ON DELETE CASCADE,
  CONSTRAINT `fk_school_regions_region` FOREIGN KEY (`region_id`) REFERENCES `regions` (`id`) ON DELETE CASCADE
) ENGINE=MyISAM DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;
