-- Add explicit per-staff permission overrides and broader project access.
-- This migration is additive; it does not alter existing staff assignments or audit rows.

CREATE TABLE `StaffPermissionOverride` (
    `id` VARCHAR(191) NOT NULL,
    `staffId` VARCHAR(191) NOT NULL,
    `permission` VARCHAR(100) NOT NULL,
    `effect` ENUM('GRANT', 'DENY') NOT NULL,
    `projectId` VARCHAR(191) NULL,
    `scopeKey` VARCHAR(191) NOT NULL,
    `reason` VARCHAR(500) NOT NULL,
    `expiresAt` DATETIME(3) NULL,
    `createdById` VARCHAR(191) NOT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    UNIQUE INDEX `StaffPermissionOverride_staffId_permission_scopeKey_key`(`staffId`, `permission`, `scopeKey`),
    INDEX `StaffPermissionOverride_staffId_expiresAt_idx`(`staffId`, `expiresAt`),
    INDEX `StaffPermissionOverride_projectId_permission_idx`(`projectId`, `permission`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE TABLE `StaffGlobalProjectAccess` (
    `id` VARCHAR(191) NOT NULL,
    `staffId` VARCHAR(191) NOT NULL,
    `reason` VARCHAR(500) NOT NULL,
    `createdById` VARCHAR(191) NOT NULL,
    `revokedById` VARCHAR(191) NULL,
    `revokedAt` DATETIME(3) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    UNIQUE INDEX `StaffGlobalProjectAccess_staffId_key`(`staffId`),
    INDEX `StaffGlobalProjectAccess_revokedAt_idx`(`revokedAt`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

ALTER TABLE `StaffPermissionOverride`
    ADD CONSTRAINT `StaffPermissionOverride_staffId_fkey`
    FOREIGN KEY (`staffId`) REFERENCES `StaffUser`(`id`)
    ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE `StaffPermissionOverride`
    ADD CONSTRAINT `StaffPermissionOverride_projectId_fkey`
    FOREIGN KEY (`projectId`) REFERENCES `Project`(`id`)
    ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE `StaffPermissionOverride`
    ADD CONSTRAINT `StaffPermissionOverride_createdById_fkey`
    FOREIGN KEY (`createdById`) REFERENCES `StaffUser`(`id`)
    ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE `StaffGlobalProjectAccess`
    ADD CONSTRAINT `StaffGlobalProjectAccess_staffId_fkey`
    FOREIGN KEY (`staffId`) REFERENCES `StaffUser`(`id`)
    ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE `StaffGlobalProjectAccess`
    ADD CONSTRAINT `StaffGlobalProjectAccess_createdById_fkey`
    FOREIGN KEY (`createdById`) REFERENCES `StaffUser`(`id`)
    ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE `StaffGlobalProjectAccess`
    ADD CONSTRAINT `StaffGlobalProjectAccess_revokedById_fkey`
    FOREIGN KEY (`revokedById`) REFERENCES `StaffUser`(`id`)
    ON DELETE RESTRICT ON UPDATE CASCADE;
