-- AlterTable
ALTER TABLE `projectsettings` ADD COLUMN `autoProceedPercentBasisPoints` INTEGER NOT NULL DEFAULT 1000;

-- CreateTable
CREATE TABLE `ProjectCharge` (
    `id` VARCHAR(191) NOT NULL,
    `projectId` VARCHAR(191) NOT NULL,
    `code` VARCHAR(64) NOT NULL,
    `label` VARCHAR(191) NOT NULL,
    `description` VARCHAR(500) NULL,
    `amountPaise` BIGINT NULL,
    `percentBasisPoints` INTEGER NULL,
    `isActive` BOOLEAN NOT NULL DEFAULT true,
    `sortOrder` INTEGER NOT NULL DEFAULT 0,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    INDEX `ProjectCharge_projectId_isActive_sortOrder_idx`(`projectId`, `isActive`, `sortOrder`),
    UNIQUE INDEX `ProjectCharge_projectId_code_key`(`projectId`, `code`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `ProjectCharge` ADD CONSTRAINT `ProjectCharge_projectId_fkey` FOREIGN KEY (`projectId`) REFERENCES `Project`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;
