CREATE TABLE `StaffRoleAssignment` (
  `id` VARCHAR(191) NOT NULL,
  `staffId` VARCHAR(191) NOT NULL,
  `role` ENUM('SALES_EXECUTIVE','FINANCE','SALES_MANAGER','SITE_HEAD','ADMIN','GRE','RSH') NOT NULL,
  `reason` VARCHAR(500) NOT NULL,
  `assignedById` VARCHAR(191) NOT NULL,
  `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updatedAt` DATETIME(3) NOT NULL,
  UNIQUE INDEX `StaffRoleAssignment_staffId_role_key` (`staffId`, `role`),
  INDEX `StaffRoleAssignment_role_idx` (`role`),
  INDEX `StaffRoleAssignment_assignedById_idx` (`assignedById`),
  PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

ALTER TABLE `StaffRoleAssignment`
  ADD CONSTRAINT `StaffRoleAssignment_staffId_fkey`
  FOREIGN KEY (`staffId`) REFERENCES `StaffUser`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE `StaffRoleAssignment`
  ADD CONSTRAINT `StaffRoleAssignment_assignedById_fkey`
  FOREIGN KEY (`assignedById`) REFERENCES `StaffUser`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;
