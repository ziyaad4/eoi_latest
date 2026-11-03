-- AlterTable
ALTER TABLE `approvalrequest` ADD COLUMN `offerId` VARCHAR(191) NULL;

-- CreateTable
CREATE TABLE `Offer` (
    `id` VARCHAR(191) NOT NULL,
    `offerNumber` VARCHAR(40) NOT NULL,
    `eoiId` VARCHAR(191) NOT NULL,
    `inventoryUnitId` VARCHAR(191) NULL,
    `revision` INTEGER NOT NULL DEFAULT 1,
    `status` ENUM('DRAFT', 'PENDING_APPROVAL', 'APPROVED', 'REJECTED', 'EXPIRED', 'ACCEPTED', 'WITHDRAWN') NOT NULL DEFAULT 'DRAFT',
    `baseAmount` DECIMAL(12, 2) NOT NULL,
    `discountAmount` DECIMAL(12, 2) NOT NULL DEFAULT 0,
    `finalAmount` DECIMAL(12, 2) NOT NULL,
    `validUntil` DATETIME(3) NULL,
    `terms` TEXT NULL,
    `notes` TEXT NULL,
    `createdById` VARCHAR(191) NOT NULL,
    `approvedById` VARCHAR(191) NULL,
    `approvedAt` DATETIME(3) NULL,
    `acceptedAt` DATETIME(3) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    UNIQUE INDEX `Offer_offerNumber_key`(`offerNumber`),
    INDEX `Offer_eoiId_status_idx`(`eoiId`, `status`),
    INDEX `Offer_inventoryUnitId_status_idx`(`inventoryUnitId`, `status`),
    INDEX `Offer_status_validUntil_idx`(`status`, `validUntil`),
    UNIQUE INDEX `Offer_eoiId_revision_key`(`eoiId`, `revision`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateIndex
CREATE INDEX `ApprovalRequest_offerId_idx` ON `ApprovalRequest`(`offerId`);

-- AddForeignKey
ALTER TABLE `ApprovalRequest` ADD CONSTRAINT `ApprovalRequest_offerId_fkey` FOREIGN KEY (`offerId`) REFERENCES `Offer`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `Offer` ADD CONSTRAINT `Offer_eoiId_fkey` FOREIGN KEY (`eoiId`) REFERENCES `EOI`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `Offer` ADD CONSTRAINT `Offer_inventoryUnitId_fkey` FOREIGN KEY (`inventoryUnitId`) REFERENCES `InventoryUnit`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `Offer` ADD CONSTRAINT `Offer_createdById_fkey` FOREIGN KEY (`createdById`) REFERENCES `StaffUser`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `Offer` ADD CONSTRAINT `Offer_approvedById_fkey` FOREIGN KEY (`approvedById`) REFERENCES `StaffUser`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;
