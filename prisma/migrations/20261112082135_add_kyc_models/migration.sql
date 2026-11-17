

-- CreateTable
CREATE TABLE `KycCase` (
    `id` VARCHAR(191) NOT NULL,
    `eoiId` VARCHAR(191) NOT NULL,
    `status` ENUM('PENDING', 'IN_PROGRESS', 'COMPLETED', 'FAILED', 'REVIEW_REQUIRED') NOT NULL DEFAULT 'PENDING',
    `startedAt` DATETIME(3) NULL,
    `completedAt` DATETIME(3) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    UNIQUE INDEX `KycCase_eoiId_key`(`eoiId`),
    INDEX `KycCase_status_updatedAt_idx`(`status`, `updatedAt`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `KycVerification` (
    `id` VARCHAR(191) NOT NULL,
    `kycCaseId` VARCHAR(191) NOT NULL,
    `type` ENUM('PAN', 'AADHAAR') NOT NULL,
    `status` ENUM('PENDING', 'IN_PROGRESS', 'VERIFIED', 'FAILED', 'REVIEW_REQUIRED') NOT NULL DEFAULT 'PENDING',
    `provider` VARCHAR(50) NOT NULL,
    `providerTransactionId` VARCHAR(191) NULL,
    `verifiedAt` DATETIME(3) NULL,
    `failureReason` VARCHAR(500) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    INDEX `KycVerification_status_updatedAt_idx`(`status`, `updatedAt`),
    UNIQUE INDEX `KycVerification_kycCaseId_type_key`(`kycCaseId`, `type`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `KycAttempt` (
    `id` VARCHAR(191) NOT NULL,
    `verificationId` VARCHAR(191) NOT NULL,
    `attemptNumber` INTEGER NOT NULL,
    `providerTransactionId` VARCHAR(191) NULL,
    `status` ENUM('PENDING', 'IN_PROGRESS', 'VERIFIED', 'FAILED', 'REVIEW_REQUIRED') NOT NULL DEFAULT 'PENDING',
    `errorCode` VARCHAR(100) NULL,
    `errorMessage` VARCHAR(500) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `KycAttempt_verificationId_createdAt_idx`(`verificationId`, `createdAt`),
    UNIQUE INDEX `KycAttempt_verificationId_attemptNumber_key`(`verificationId`, `attemptNumber`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `KycCase` ADD CONSTRAINT `KycCase_eoiId_fkey` FOREIGN KEY (`eoiId`) REFERENCES `EOI`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `KycVerification` ADD CONSTRAINT `KycVerification_kycCaseId_fkey` FOREIGN KEY (`kycCaseId`) REFERENCES `KycCase`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `KycAttempt` ADD CONSTRAINT `KycAttempt_verificationId_fkey` FOREIGN KEY (`verificationId`) REFERENCES `KycVerification`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;
