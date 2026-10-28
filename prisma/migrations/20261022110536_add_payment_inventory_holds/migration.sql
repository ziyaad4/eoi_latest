-- CreateTable
CREATE TABLE `EOI` (
    `id` VARCHAR(191) NOT NULL,
    `eoiNumber` VARCHAR(40) NOT NULL,
    `customerId` VARCHAR(191) NOT NULL,
    `projectId` VARCHAR(191) NOT NULL,
    `enquiryId` VARCHAR(191) NULL,
    `createdById` VARCHAR(191) NOT NULL,
    `status` ENUM('DRAFT', 'SUBMITTED', 'PAYMENT_PENDING', 'PAYMENT_RECEIVED', 'PAYMENT_REALIZED', 'KYC_PENDING', 'ALLOTMENT_PENDING', 'ALLOTTED', 'CANCELLED') NOT NULL DEFAULT 'DRAFT',
    `amount` DECIMAL(12, 2) NULL,
    `submittedAt` DATETIME(3) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    UNIQUE INDEX `EOI_eoiNumber_key`(`eoiNumber`),
    INDEX `EOI_customerId_createdAt_idx`(`customerId`, `createdAt`),
    INDEX `EOI_projectId_status_idx`(`projectId`, `status`),
    INDEX `EOI_createdById_status_idx`(`createdById`, `status`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `EOILine` (
    `id` VARCHAR(191) NOT NULL,
    `eoiId` VARCHAR(191) NOT NULL,
    `inventoryUnitId` VARCHAR(191) NULL,
    `status` ENUM('PENDING', 'SELECTED', 'HOLD', 'ALLOTTED', 'CANCELLED') NOT NULL DEFAULT 'PENDING',
    `selectedAt` DATETIME(3) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    INDEX `EOILine_eoiId_status_idx`(`eoiId`, `status`),
    INDEX `EOILine_inventoryUnitId_status_idx`(`inventoryUnitId`, `status`),
    UNIQUE INDEX `EOILine_eoiId_inventoryUnitId_key`(`eoiId`, `inventoryUnitId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `Payment` (
    `id` VARCHAR(191) NOT NULL,
    `eoiId` VARCHAR(191) NOT NULL,
    `amountDue` DECIMAL(12, 2) NOT NULL,
    `amountPaid` DECIMAL(12, 2) NOT NULL DEFAULT 0,
    `status` ENUM('LINK_CREATED', 'PENDING', 'PAID', 'FAILED', 'EXPIRED', 'REFUNDED') NOT NULL DEFAULT 'LINK_CREATED',
    `paymentLink` TEXT NULL,
    `gatewayOrderId` VARCHAR(191) NULL,
    `gatewayPaymentId` VARCHAR(191) NULL,
    `paidAt` DATETIME(3) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    UNIQUE INDEX `Payment_eoiId_key`(`eoiId`),
    UNIQUE INDEX `Payment_gatewayOrderId_key`(`gatewayOrderId`),
    UNIQUE INDEX `Payment_gatewayPaymentId_key`(`gatewayPaymentId`),
    INDEX `Payment_status_createdAt_idx`(`status`, `createdAt`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `InventoryHold` (
    `id` VARCHAR(191) NOT NULL,
    `inventoryUnitId` VARCHAR(191) NOT NULL,
    `eoiId` VARCHAR(191) NOT NULL,
    `status` ENUM('ACTIVE', 'EXPIRED', 'RELEASED', 'CONVERTED') NOT NULL DEFAULT 'ACTIVE',
    `heldAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `expiresAt` DATETIME(3) NOT NULL,
    `releasedAt` DATETIME(3) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    INDEX `InventoryHold_inventoryUnitId_status_expiresAt_idx`(`inventoryUnitId`, `status`, `expiresAt`),
    INDEX `InventoryHold_eoiId_status_idx`(`eoiId`, `status`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `EOI` ADD CONSTRAINT `EOI_customerId_fkey` FOREIGN KEY (`customerId`) REFERENCES `Customer`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `EOI` ADD CONSTRAINT `EOI_projectId_fkey` FOREIGN KEY (`projectId`) REFERENCES `Project`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `EOI` ADD CONSTRAINT `EOI_enquiryId_fkey` FOREIGN KEY (`enquiryId`) REFERENCES `Enquiry`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `EOI` ADD CONSTRAINT `EOI_createdById_fkey` FOREIGN KEY (`createdById`) REFERENCES `StaffUser`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `EOILine` ADD CONSTRAINT `EOILine_eoiId_fkey` FOREIGN KEY (`eoiId`) REFERENCES `EOI`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `EOILine` ADD CONSTRAINT `EOILine_inventoryUnitId_fkey` FOREIGN KEY (`inventoryUnitId`) REFERENCES `InventoryUnit`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `Payment` ADD CONSTRAINT `Payment_eoiId_fkey` FOREIGN KEY (`eoiId`) REFERENCES `EOI`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `InventoryHold` ADD CONSTRAINT `InventoryHold_inventoryUnitId_fkey` FOREIGN KEY (`inventoryUnitId`) REFERENCES `InventoryUnit`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `InventoryHold` ADD CONSTRAINT `InventoryHold_eoiId_fkey` FOREIGN KEY (`eoiId`) REFERENCES `EOI`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;
