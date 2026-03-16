-- Migration: Add region_admins table to link users with regions for Regional Admin role

CREATE TABLE IF NOT EXISTS `region_admins` (
  `id` int NOT NULL AUTO_INCREMENT,
  `user_id` int NOT NULL,
  `region_id` int NOT NULL,
  `created_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `region_admin_unique` (`user_id`,`region_id`),
  KEY `idx_region_admins_region` (`region_id`),
  CONSTRAINT `fk_region_admins_user` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE,
  CONSTRAINT `fk_region_admins_region` FOREIGN KEY (`region_id`) REFERENCES `regions` (`id`) ON DELETE CASCADE
) ENGINE=MyISAM DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

ALTER TABLE `users`
  MODIFY `role` ENUM('admin','student','reviewer','school','teacher','regional')
  COLLATE utf8mb4_general_ci
  NOT NULL
  DEFAULT 'student';