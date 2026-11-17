-- AlterTable
ALTER TABLE `allotmentparticipant` ADD COLUMN `offerId` VARCHAR(191) NULL,
    MODIFY `eoiId` VARCHAR(191) NULL;

-- AlterTable
ALTER TABLE `bookingapplicant` ADD COLUMN `aadhaarLast4` CHAR(4) NULL,
    ADD COLUMN `address` TEXT NULL,
    ADD COLUMN `city` VARCHAR(100) NULL,
    ADD COLUMN `dateOfBirth` DATETIME(3) NULL,
    ADD COLUMN `panLast4` CHAR(4) NULL,
    ADD COLUMN `pinCode` VARCHAR(10) NULL,
    ADD COLUMN `state` VARCHAR(100) NULL;

-- AlterTable
ALTER TABLE `customerotpchallenge` ADD COLUMN `customerLinkId` VARCHAR(191) NULL;

-- AlterTable
ALTER TABLE `offerpayment` ADD COLUMN `costSheetId` VARCHAR(191) NULL,
    ADD COLUMN `paymentPurpose` ENUM('BOOKING', 'BALANCE', 'OTHER') NOT NULL DEFAULT 'BOOKING';

-- CreateTable
CREATE TABLE `BookingApplicantKyc` (
    `id` VARCHAR(191) NOT NULL,
    `applicantId` VARCHAR(191) NOT NULL,
    `type` ENUM('PAN', 'AADHAAR', 'PASSPORT', 'ADDRESS_PROOF', 'OTHER') NOT NULL,
    `status` ENUM('PENDING', 'IN_PROGRESS', 'VERIFIED', 'FAILED', 'MANUAL_REVIEW') NOT NULL DEFAULT 'PENDING',
    `provider` VARCHAR(64) NULL,
    `providerReference` VARCHAR(191) NULL,
    `verifiedAt` DATETIME(3) NULL,
    `failureReason` VARCHAR(500) NULL,
    `attempts` INTEGER NOT NULL DEFAULT 0,
    `lastAttemptAt` DATETIME(3) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    INDEX `BookingApplicantKyc_status_updatedAt_idx`(`status`, `updatedAt`),
    UNIQUE INDEX `BookingApplicantKyc_applicantId_type_key`(`applicantId`, `type`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateIndex
CREATE INDEX `AllotmentParticipant_offerId_idx` ON `AllotmentParticipant`(`offerId`);

-- CreateIndex
CREATE UNIQUE INDEX `AllotmentParticipant_scheduleId_offerId_key` ON `AllotmentParticipant`(`scheduleId`, `offerId`);

-- AddForeignKey
ALTER TABLE `AllotmentParticipant` ADD CONSTRAINT `AllotmentParticipant_offerId_fkey` FOREIGN KEY (`offerId`) REFERENCES `Offer`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `BookingApplicantKyc` ADD CONSTRAINT `BookingApplicantKyc_applicantId_fkey` FOREIGN KEY (`applicantId`) REFERENCES `BookingApplicant`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `OfferPayment` ADD CONSTRAINT `OfferPayment_costSheetId_fkey` FOREIGN KEY (`costSheetId`) REFERENCES `CostSheet`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `CustomerOtpChallenge` ADD CONSTRAINT `CustomerOtpChallenge_customerLinkId_fkey` FOREIGN KEY (`customerLinkId`) REFERENCES `CustomerLink`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;
