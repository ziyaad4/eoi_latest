-- EOI unit-type pricing foundation.
-- Existing EOI amounts are deliberately not rewritten: they remain historical snapshots
-- in the legacy Decimal field until the application pricing flow is migrated in Step 2.

CREATE TABLE `UnitType` (
    `id` VARCHAR(191) NOT NULL,
    `projectId` VARCHAR(191) NOT NULL,
    `name` VARCHAR(100) NOT NULL,
    `active` BOOLEAN NOT NULL DEFAULT true,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,
    UNIQUE INDEX `UnitType_projectId_name_key`(`projectId`, `name`),
    UNIQUE INDEX `UnitType_id_projectId_key`(`id`, `projectId`),
    INDEX `UnitType_projectId_active_idx`(`projectId`, `active`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

ALTER TABLE `InventoryUnit` ADD COLUMN `unitTypeId` VARCHAR(191) NULL;

-- Create one canonical type for each distinct inventory type in each project.
INSERT INTO `UnitType` (`id`, `projectId`, `name`, `active`, `createdAt`, `updatedAt`)
SELECT UUID(), grouped.`projectId`, grouped.`typeName`, true, CURRENT_TIMESTAMP(3), CURRENT_TIMESTAMP(3)
FROM (
    SELECT `projectId`, TRIM(`type`) AS `typeName`
    FROM `InventoryUnit`
    WHERE TRIM(`type`) <> ''
    GROUP BY `projectId`, TRIM(`type`)
) AS grouped;

-- Link existing inventory units to their project-scoped canonical type.
UPDATE `InventoryUnit` AS inventory
INNER JOIN `UnitType` AS unitType
    ON unitType.`projectId` = inventory.`projectId`
   AND unitType.`name` = TRIM(inventory.`type`)
SET inventory.`unitTypeId` = unitType.`id`;

CREATE TABLE `EoiAmount` (
    `id` VARCHAR(191) NOT NULL,
    `projectId` VARCHAR(191) NOT NULL,
    `unitTypeId` VARCHAR(191) NOT NULL,
    `amountPaise` BIGINT NOT NULL,
    `version` INTEGER NOT NULL,
    `status` ENUM('ACTIVE', 'SUPERSEDED') NOT NULL DEFAULT 'ACTIVE',
    `currentForUnitTypeId` VARCHAR(191) NULL,
    `effectiveFrom` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `createdById` VARCHAR(191) NULL,
    `approvedById` VARCHAR(191) NULL,
    `approvedAt` DATETIME(3) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    UNIQUE INDEX `EoiAmount_unitTypeId_version_key`(`unitTypeId`, `version`),
    UNIQUE INDEX `EoiAmount_currentForUnitTypeId_key`(`currentForUnitTypeId`),
    INDEX `EoiAmount_projectId_unitTypeId_status_idx`(`projectId`, `unitTypeId`, `status`),
    INDEX `EoiAmount_unitTypeId_projectId_idx`(`unitTypeId`, `projectId`),
    INDEX `EoiAmount_createdById_createdAt_idx`(`createdById`, `createdAt`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- Seed each existing unit type with its project's current EOI amount.
-- Zero-value projects remain Not set and receive no active price record.
INSERT INTO `EoiAmount` (`id`, `projectId`, `unitTypeId`, `amountPaise`, `version`, `status`, `currentForUnitTypeId`, `effectiveFrom`, `approvedAt`, `createdAt`)
SELECT UUID(), unitType.`projectId`, unitType.`id`, CAST(ROUND(project.`eoiAmount` * 100, 0) AS SIGNED), 1, 'ACTIVE', unitType.`id`, CURRENT_TIMESTAMP(3), CURRENT_TIMESTAMP(3), CURRENT_TIMESTAMP(3)
FROM `UnitType` AS unitType
INNER JOIN `Project` AS project ON project.`id` = unitType.`projectId`
WHERE project.`eoiAmount` > 0;

ALTER TABLE `InventoryUnit`
    ADD INDEX `InventoryUnit_unitTypeId_idx`(`unitTypeId`),
    ADD CONSTRAINT `InventoryUnit_unitTypeId_projectId_fkey` FOREIGN KEY (`unitTypeId`, `projectId`) REFERENCES `UnitType`(`id`, `projectId`) ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE `UnitType`
    ADD CONSTRAINT `UnitType_projectId_fkey` FOREIGN KEY (`projectId`) REFERENCES `Project`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

CREATE TABLE `EoiAmountChangeRequest` (
    `id` VARCHAR(191) NOT NULL,
    `projectId` VARCHAR(191) NOT NULL,
    `unitTypeId` VARCHAR(191) NOT NULL,
    `oldAmountPaise` BIGINT NOT NULL,
    `newAmountPaise` BIGINT NOT NULL,
    `requestedById` VARCHAR(191) NOT NULL,
    `status` ENUM('PENDING', 'APPROVED', 'REJECTED') NOT NULL DEFAULT 'PENDING',
    `decisionNote` TEXT NULL,
    `appliedAt` DATETIME(3) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,
    INDEX `EoiAmountChangeRequest_projectId_status_createdAt_idx`(`projectId`, `status`, `createdAt`),
    INDEX `EoiAmountChangeRequest_unitTypeId_status_idx`(`unitTypeId`, `status`),
    INDEX `EoiAmountChangeRequest_unitTypeId_projectId_idx`(`unitTypeId`, `projectId`),
    INDEX `EoiAmountChangeRequest_requestedById_createdAt_idx`(`requestedById`, `createdAt`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE TABLE `EoiAmountChangeApproval` (
    `id` VARCHAR(191) NOT NULL,
    `requestId` VARCHAR(191) NOT NULL,
    `approverRole` ENUM('SITE_HEAD', 'RSH') NOT NULL,
    `approverId` VARCHAR(191) NOT NULL,
    `decision` ENUM('APPROVED', 'REJECTED') NOT NULL,
    `decisionNote` TEXT NULL,
    `decidedAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    UNIQUE INDEX `EoiAmountChangeApproval_requestId_approverRole_key`(`requestId`, `approverRole`),
    INDEX `EoiAmountChangeApproval_approverId_decidedAt_idx`(`approverId`, `decidedAt`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

ALTER TABLE `EoiAmount`
    ADD CONSTRAINT `EoiAmount_projectId_fkey` FOREIGN KEY (`projectId`) REFERENCES `Project`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE,
    ADD CONSTRAINT `EoiAmount_unitTypeId_projectId_fkey` FOREIGN KEY (`unitTypeId`, `projectId`) REFERENCES `UnitType`(`id`, `projectId`) ON DELETE RESTRICT ON UPDATE CASCADE,
    ADD CONSTRAINT `EoiAmount_createdById_fkey` FOREIGN KEY (`createdById`) REFERENCES `StaffUser`(`id`) ON DELETE SET NULL ON UPDATE CASCADE,
    ADD CONSTRAINT `EoiAmount_approvedById_fkey` FOREIGN KEY (`approvedById`) REFERENCES `StaffUser`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE `EoiAmountChangeRequest`
    ADD CONSTRAINT `EoiAmountChangeRequest_projectId_fkey` FOREIGN KEY (`projectId`) REFERENCES `Project`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE,
    ADD CONSTRAINT `EoiAmountChangeRequest_unitTypeId_projectId_fkey` FOREIGN KEY (`unitTypeId`, `projectId`) REFERENCES `UnitType`(`id`, `projectId`) ON DELETE RESTRICT ON UPDATE CASCADE,
    ADD CONSTRAINT `EoiAmountChangeRequest_requestedById_fkey` FOREIGN KEY (`requestedById`) REFERENCES `StaffUser`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE `EoiAmountChangeApproval`
    ADD CONSTRAINT `EoiAmountChangeApproval_requestId_fkey` FOREIGN KEY (`requestId`) REFERENCES `EoiAmountChangeRequest`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE,
    ADD CONSTRAINT `EoiAmountChangeApproval_approverId_fkey` FOREIGN KEY (`approverId`) REFERENCES `StaffUser`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE `EOI`
    ADD COLUMN `unitTypeId` VARCHAR(191) NULL,
    ADD COLUMN `eoiAmountId` VARCHAR(191) NULL,
    ADD COLUMN `amountChargedPaise` BIGINT NULL,
    ADD COLUMN `pricingVersion` INTEGER NULL;

ALTER TABLE `EOI`
    ADD INDEX `EOI_unitTypeId_idx`(`unitTypeId`);

ALTER TABLE `EOI`
    ADD INDEX `EOI_eoiAmountId_idx`(`eoiAmountId`);

ALTER TABLE `EOI`
    ADD CONSTRAINT `EOI_unitTypeId_projectId_fkey` FOREIGN KEY (`unitTypeId`, `projectId`) REFERENCES `UnitType`(`id`, `projectId`) ON DELETE RESTRICT ON UPDATE CASCADE,
    ADD CONSTRAINT `EOI_eoiAmountId_fkey` FOREIGN KEY (`eoiAmountId`) REFERENCES `EoiAmount`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;
