-- DropIndex
DROP INDEX `EOI_unitTypeId_idx` ON `eoi`;

-- DropIndex
DROP INDEX `InventoryUnit_unitTypeId_idx` ON `inventoryunit`;

-- CreateTable
CREATE TABLE `SalesforceIntegration` (
    `id` VARCHAR(191) NOT NULL,
    `organizationId` VARCHAR(18) NOT NULL,
    `instanceUrl` TEXT NOT NULL,
    `encryptedAccessToken` LONGTEXT NOT NULL,
    `encryptedRefreshToken` LONGTEXT NOT NULL,
    `scopes` TEXT NOT NULL,
    `status` ENUM('CONNECTED', 'DISCONNECTED', 'ERROR') NOT NULL DEFAULT 'CONNECTED',
    `connectedById` VARCHAR(191) NOT NULL,
    `lastConnectedAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `lastRefreshedAt` DATETIME(3) NULL,
    `lastError` TEXT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    UNIQUE INDEX `SalesforceIntegration_organizationId_key`(`organizationId`),
    INDEX `SalesforceIntegration_connectedById_idx`(`connectedById`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `SalesforceIntegration` ADD CONSTRAINT `SalesforceIntegration_connectedById_fkey` FOREIGN KEY (`connectedById`) REFERENCES `StaffUser`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- RenameIndex
ALTER TABLE `eoi` RENAME INDEX `EOI_unitTypeId_projectId_fkey` TO `EOI_unitTypeId_projectId_idx`;

-- RenameIndex
ALTER TABLE `inventoryunit` RENAME INDEX `InventoryUnit_unitTypeId_projectId_fkey` TO `InventoryUnit_unitTypeId_projectId_idx`;
