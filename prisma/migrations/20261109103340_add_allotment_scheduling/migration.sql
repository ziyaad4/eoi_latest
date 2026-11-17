-- CreateTable
CREATE TABLE `AllotmentSchedule` (
    `id` VARCHAR(191) NOT NULL,
    `projectId` VARCHAR(191) NOT NULL,
    `allotmentDate` DATETIME(3) NOT NULL,
    `venue` VARCHAR(191) NOT NULL,
    `timeSlot` VARCHAR(100) NOT NULL,
    `format` ENUM('PHYSICAL', 'VIDEO_CALL') NOT NULL,
    `status` ENUM('DRAFT', 'SCHEDULED', 'COMPLETED', 'CANCELLED') NOT NULL DEFAULT 'DRAFT',
    `createdById` VARCHAR(191) NOT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    INDEX `AllotmentSchedule_projectId_allotmentDate_idx`(`projectId`, `allotmentDate`),
    INDEX `AllotmentSchedule_status_allotmentDate_idx`(`status`, `allotmentDate`),
    INDEX `AllotmentSchedule_createdById_createdAt_idx`(`createdById`, `createdAt`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `AllotmentParticipant` (
    `id` VARCHAR(191) NOT NULL,
    `scheduleId` VARCHAR(191) NOT NULL,
    `eoiId` VARCHAR(191) NOT NULL,
    `customerId` VARCHAR(191) NOT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    INDEX `AllotmentParticipant_eoiId_idx`(`eoiId`),
    INDEX `AllotmentParticipant_customerId_idx`(`customerId`),
    UNIQUE INDEX `AllotmentParticipant_scheduleId_eoiId_key`(`scheduleId`, `eoiId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `AllotmentInvitation` (
    `id` VARCHAR(191) NOT NULL,
    `participantId` VARCHAR(191) NOT NULL,
    `stage` ENUM('DAYS_7_BEFORE', 'DAYS_3_BEFORE', 'HOURS_24_BEFORE') NOT NULL,
    `scheduledAt` DATETIME(3) NOT NULL,
    `status` ENUM('PENDING', 'READY', 'SENT', 'FAILED', 'CANCELLED') NOT NULL DEFAULT 'PENDING',
    `sentAt` DATETIME(3) NULL,
    `lastError` TEXT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    INDEX `AllotmentInvitation_status_scheduledAt_idx`(`status`, `scheduledAt`),
    UNIQUE INDEX `AllotmentInvitation_participantId_stage_key`(`participantId`, `stage`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `AllotmentSchedule` ADD CONSTRAINT `AllotmentSchedule_projectId_fkey` FOREIGN KEY (`projectId`) REFERENCES `Project`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `AllotmentSchedule` ADD CONSTRAINT `AllotmentSchedule_createdById_fkey` FOREIGN KEY (`createdById`) REFERENCES `StaffUser`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `AllotmentParticipant` ADD CONSTRAINT `AllotmentParticipant_scheduleId_fkey` FOREIGN KEY (`scheduleId`) REFERENCES `AllotmentSchedule`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `AllotmentParticipant` ADD CONSTRAINT `AllotmentParticipant_eoiId_fkey` FOREIGN KEY (`eoiId`) REFERENCES `EOI`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `AllotmentParticipant` ADD CONSTRAINT `AllotmentParticipant_customerId_fkey` FOREIGN KEY (`customerId`) REFERENCES `Customer`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `AllotmentInvitation` ADD CONSTRAINT `AllotmentInvitation_participantId_fkey` FOREIGN KEY (`participantId`) REFERENCES `AllotmentParticipant`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;
