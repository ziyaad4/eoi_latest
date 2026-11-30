-- AlterTable
ALTER TABLE `approvalrequest` MODIFY `type` ENUM('DISCOUNT', 'EOI_CANCELLATION', 'REFUND', 'INVENTORY_HOLD', 'BOOKING_THRESHOLD', 'UNIT_RELEASE', 'MANAGEMENT_HOLD', 'OTHER') NOT NULL;

-- AlterTable
ALTER TABLE `inventoryunit` ADD COLUMN `version` INTEGER NOT NULL DEFAULT 0;

-- AlterTable
ALTER TABLE `offer` ADD COLUMN `closedWonAt` DATETIME(3) NULL,
    ADD COLUMN `workflowStage` ENUM('ENTRY', 'UNIT', 'COST_SHEET', 'PAYMENT', 'KYC_AND_SIGN', 'CLOSED_WON') NOT NULL DEFAULT 'ENTRY';

-- AlterTable
ALTER TABLE `staffuser` MODIFY `role` ENUM('SALES_EXECUTIVE', 'FINANCE', 'SALES_MANAGER', 'SITE_HEAD', 'ADMIN', 'GRE', 'RSH') NOT NULL DEFAULT 'SALES_EXECUTIVE';

-- CreateTable
CREATE TABLE `ProjectSettings` (
    `id` VARCHAR(191) NOT NULL,
    `projectId` VARCHAR(191) NOT NULL,
    `phase` ENUM('EOI', 'DIRECT') NOT NULL DEFAULT 'DIRECT',
    `allotmentStartAt` DATETIME(3) NULL,
    `allotmentEndAt` DATETIME(3) NULL,
    `directSwitchAt` DATETIME(3) NULL,
    `discussionHoldMinutes` INTEGER NOT NULL DEFAULT 30,
    `salesManagerHoldMaxMinutes` INTEGER NOT NULL DEFAULT 1440,
    `defaultBookingPercentBasisPoints` INTEGER NOT NULL DEFAULT 1000,
    `belowThresholdPercentBasisPoints` INTEGER NOT NULL DEFAULT 500,
    `closedWonPercentBasisPoints` INTEGER NOT NULL DEFAULT 500,
    `bookingLinkValidityMinutes` INTEGER NOT NULL DEFAULT 4320,
    `paymentLinkValidityMinutes` INTEGER NOT NULL DEFAULT 30,
    `otpValiditySeconds` INTEGER NOT NULL DEFAULT 600,
    `otpMaxAttempts` INTEGER NOT NULL DEFAULT 3,
    `reminderCadenceHours` JSON NULL,
    `approvalHierarchy` JSON NULL,
    `inventoryOpen` BOOLEAN NOT NULL DEFAULT true,
    `termsVersion` VARCHAR(64) NULL,
    `termsContent` LONGTEXT NULL,
    `updatedById` VARCHAR(191) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    UNIQUE INDEX `ProjectSettings_projectId_key`(`projectId`),
    INDEX `ProjectSettings_phase_allotmentEndAt_idx`(`phase`, `allotmentEndAt`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `ProjectStaffAccess` (
    `id` VARCHAR(191) NOT NULL,
    `projectId` VARCHAR(191) NOT NULL,
    `staffId` VARCHAR(191) NOT NULL,
    `canManage` BOOLEAN NOT NULL DEFAULT false,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    INDEX `ProjectStaffAccess_staffId_canManage_idx`(`staffId`, `canManage`),
    UNIQUE INDEX `ProjectStaffAccess_projectId_staffId_key`(`projectId`, `staffId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `AuditLog` (
    `id` VARCHAR(191) NOT NULL,
    `projectId` VARCHAR(191) NULL,
    `actorId` VARCHAR(191) NULL,
    `action` VARCHAR(100) NOT NULL,
    `entityType` VARCHAR(100) NOT NULL,
    `entityId` VARCHAR(191) NOT NULL,
    `before` JSON NULL,
    `after` JSON NULL,
    `ipAddress` VARCHAR(64) NULL,
    `userAgent` VARCHAR(500) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `AuditLog_projectId_createdAt_idx`(`projectId`, `createdAt`),
    INDEX `AuditLog_entityType_entityId_createdAt_idx`(`entityType`, `entityId`, `createdAt`),
    INDEX `AuditLog_actorId_createdAt_idx`(`actorId`, `createdAt`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `DiscountOption` (
    `id` VARCHAR(191) NOT NULL,
    `projectId` VARCHAR(191) NOT NULL,
    `name` VARCHAR(191) NOT NULL,
    `description` VARCHAR(500) NULL,
    `amountPaise` BIGINT NULL,
    `percentBps` INTEGER NULL,
    `isActive` BOOLEAN NOT NULL DEFAULT true,
    `sortOrder` INTEGER NOT NULL DEFAULT 0,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    INDEX `DiscountOption_projectId_isActive_sortOrder_idx`(`projectId`, `isActive`, `sortOrder`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `ProjectPaymentPlan` (
    `id` VARCHAR(191) NOT NULL,
    `projectId` VARCHAR(191) NOT NULL,
    `name` VARCHAR(191) NOT NULL,
    `description` TEXT NULL,
    `milestones` JSON NOT NULL,
    `isActive` BOOLEAN NOT NULL DEFAULT true,
    `sortOrder` INTEGER NOT NULL DEFAULT 0,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    INDEX `ProjectPaymentPlan_projectId_isActive_sortOrder_idx`(`projectId`, `isActive`, `sortOrder`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `PromoCode` (
    `id` VARCHAR(191) NOT NULL,
    `projectId` VARCHAR(191) NOT NULL,
    `code` VARCHAR(64) NOT NULL,
    `description` VARCHAR(500) NULL,
    `discountAmountPaise` BIGINT NULL,
    `discountPercentBps` INTEGER NULL,
    `startsAt` DATETIME(3) NULL,
    `expiresAt` DATETIME(3) NULL,
    `maxRedemptions` INTEGER NULL,
    `redemptionCount` INTEGER NOT NULL DEFAULT 0,
    `isActive` BOOLEAN NOT NULL DEFAULT true,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    INDEX `PromoCode_projectId_isActive_expiresAt_idx`(`projectId`, `isActive`, `expiresAt`),
    UNIQUE INDEX `PromoCode_projectId_code_key`(`projectId`, `code`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `CostSheet` (
    `id` VARCHAR(191) NOT NULL,
    `offerId` VARCHAR(191) NOT NULL,
    `revision` INTEGER NOT NULL DEFAULT 1,
    `status` ENUM('DRAFT', 'PENDING_APPROVAL', 'APPROVED', 'SUPERSEDED', 'REVOKED') NOT NULL DEFAULT 'DRAFT',
    `currency` VARCHAR(3) NOT NULL DEFAULT 'INR',
    `baseAmountPaise` BIGINT NOT NULL,
    `discountAmountPaise` BIGINT NOT NULL DEFAULT 0,
    `promoDiscountPaise` BIGINT NOT NULL DEFAULT 0,
    `totalAmountPaise` BIGINT NOT NULL,
    `eoiPrepaymentPaise` BIGINT NOT NULL DEFAULT 0,
    `bookingPercentBasisPoints` INTEGER NOT NULL DEFAULT 1000,
    `bookingAmountPaise` BIGINT NOT NULL,
    `dueNowPaise` BIGINT NOT NULL,
    `discountSnapshot` JSON NULL,
    `paymentPlanSnapshot` JSON NULL,
    `promoSnapshot` JSON NULL,
    `approvedById` VARCHAR(191) NULL,
    `approvedAt` DATETIME(3) NULL,
    `immutableAt` DATETIME(3) NULL,
    `createdById` VARCHAR(191) NOT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    INDEX `CostSheet_offerId_status_createdAt_idx`(`offerId`, `status`, `createdAt`),
    UNIQUE INDEX `CostSheet_offerId_revision_key`(`offerId`, `revision`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `CostSheetLine` (
    `id` VARCHAR(191) NOT NULL,
    `costSheetId` VARCHAR(191) NOT NULL,
    `code` VARCHAR(64) NOT NULL,
    `label` VARCHAR(191) NOT NULL,
    `description` VARCHAR(500) NULL,
    `quantity` INTEGER NOT NULL DEFAULT 1,
    `unitAmountPaise` BIGINT NOT NULL,
    `totalAmountPaise` BIGINT NOT NULL,
    `sortOrder` INTEGER NOT NULL DEFAULT 0,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `CostSheetLine_costSheetId_sortOrder_idx`(`costSheetId`, `sortOrder`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `CustomerLink` (
    `id` VARCHAR(191) NOT NULL,
    `offerId` VARCHAR(191) NOT NULL,
    `costSheetId` VARCHAR(191) NULL,
    `purpose` ENUM('BOOKING', 'BALANCE_PAYMENT') NOT NULL,
    `tokenHash` VARCHAR(128) NOT NULL,
    `expiresAt` DATETIME(3) NOT NULL,
    `maxUses` INTEGER NOT NULL DEFAULT 1,
    `useCount` INTEGER NOT NULL DEFAULT 0,
    `lastUsedAt` DATETIME(3) NULL,
    `revokedAt` DATETIME(3) NULL,
    `createdById` VARCHAR(191) NOT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    UNIQUE INDEX `CustomerLink_tokenHash_key`(`tokenHash`),
    INDEX `CustomerLink_offerId_purpose_expiresAt_idx`(`offerId`, `purpose`, `expiresAt`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `BookingApplicant` (
    `id` VARCHAR(191) NOT NULL,
    `offerId` VARCHAR(191) NOT NULL,
    `customerId` VARCHAR(191) NULL,
    `fullName` VARCHAR(191) NOT NULL,
    `mobileNumber` VARCHAR(20) NOT NULL,
    `email` VARCHAR(191) NULL,
    `relationship` VARCHAR(100) NULL,
    `isPrimary` BOOLEAN NOT NULL DEFAULT false,
    `sortOrder` INTEGER NOT NULL DEFAULT 0,
    `mobileVerifiedAt` DATETIME(3) NULL,
    `panStatus` ENUM('PENDING', 'IN_PROGRESS', 'VERIFIED', 'FAILED', 'MANUAL_REVIEW') NOT NULL DEFAULT 'PENDING',
    `aadhaarStatus` ENUM('PENDING', 'IN_PROGRESS', 'VERIFIED', 'FAILED', 'MANUAL_REVIEW') NOT NULL DEFAULT 'PENDING',
    `passportStatus` ENUM('PENDING', 'IN_PROGRESS', 'VERIFIED', 'FAILED', 'MANUAL_REVIEW') NOT NULL DEFAULT 'PENDING',
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    INDEX `BookingApplicant_offerId_sortOrder_idx`(`offerId`, `sortOrder`),
    INDEX `BookingApplicant_offerId_isPrimary_idx`(`offerId`, `isPrimary`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `KycDocument` (
    `id` VARCHAR(191) NOT NULL,
    `applicantId` VARCHAR(191) NOT NULL,
    `documentType` ENUM('PAN', 'AADHAAR', 'PASSPORT', 'ADDRESS_PROOF', 'OTHER') NOT NULL,
    `storageKey` VARCHAR(512) NOT NULL,
    `originalName` VARCHAR(191) NOT NULL,
    `mimeType` VARCHAR(100) NOT NULL,
    `sizeBytes` INTEGER NOT NULL,
    `checksumSha256` CHAR(64) NOT NULL,
    `scanStatus` VARCHAR(32) NOT NULL DEFAULT 'PENDING',
    `uploadedAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `KycDocument_applicantId_documentType_idx`(`applicantId`, `documentType`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `ConsentRecord` (
    `id` VARCHAR(191) NOT NULL,
    `offerId` VARCHAR(191) NOT NULL,
    `applicantId` VARCHAR(191) NULL,
    `customerLinkId` VARCHAR(191) NULL,
    `costSheetId` VARCHAR(191) NULL,
    `policyType` ENUM('COST_SHEET', 'TERMS_AND_CONDITIONS', 'PRIVACY', 'E_SIGN') NOT NULL,
    `policyVersion` VARCHAR(64) NOT NULL,
    `policyHash` CHAR(64) NOT NULL,
    `acceptedAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `ipAddress` VARCHAR(64) NULL,
    `userAgent` VARCHAR(500) NULL,

    INDEX `ConsentRecord_offerId_policyType_acceptedAt_idx`(`offerId`, `policyType`, `acceptedAt`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `OfferPayment` (
    `id` VARCHAR(191) NOT NULL,
    `offerId` VARCHAR(191) NOT NULL,
    `amountPaise` BIGINT NOT NULL,
    `method` ENUM('RAZORPAY', 'CHEQUE', 'DEMAND_DRAFT', 'BANK_TRANSFER', 'UPI', 'CASH', 'OTHER') NOT NULL,
    `status` ENUM('CREATED', 'PENDING', 'ACKNOWLEDGED', 'REALISED', 'BOUNCED', 'FAILED', 'REFUNDED', 'CANCELLED') NOT NULL DEFAULT 'CREATED',
    `gatewayOrderId` VARCHAR(191) NULL,
    `gatewayPaymentId` VARCHAR(191) NULL,
    `gatewayEventId` VARCHAR(191) NULL,
    `idempotencyKey` VARCHAR(191) NOT NULL,
    `instrumentNumber` VARCHAR(100) NULL,
    `instrumentBank` VARCHAR(191) NULL,
    `instrumentDate` DATETIME(3) NULL,
    `proofStorageKey` VARCHAR(512) NULL,
    `acknowledgedAt` DATETIME(3) NULL,
    `realisedAt` DATETIME(3) NULL,
    `enteredById` VARCHAR(191) NOT NULL,
    `verifiedById` VARCHAR(191) NULL,
    `failureReason` VARCHAR(500) NULL,
    `metadata` JSON NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    UNIQUE INDEX `OfferPayment_gatewayOrderId_key`(`gatewayOrderId`),
    UNIQUE INDEX `OfferPayment_gatewayPaymentId_key`(`gatewayPaymentId`),
    UNIQUE INDEX `OfferPayment_gatewayEventId_key`(`gatewayEventId`),
    UNIQUE INDEX `OfferPayment_idempotencyKey_key`(`idempotencyKey`),
    INDEX `OfferPayment_offerId_status_createdAt_idx`(`offerId`, `status`, `createdAt`),
    INDEX `OfferPayment_status_createdAt_idx`(`status`, `createdAt`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `AllotmentNotificationJob` (
    `id` VARCHAR(191) NOT NULL,
    `offerId` VARCHAR(191) NOT NULL,
    `channel` VARCHAR(32) NOT NULL,
    `templateKey` VARCHAR(100) NOT NULL,
    `recipient` VARCHAR(191) NOT NULL,
    `payload` JSON NOT NULL,
    `scheduledAt` DATETIME(3) NOT NULL,
    `status` ENUM('PENDING', 'PROCESSING', 'SENT', 'FAILED', 'CANCELLED') NOT NULL DEFAULT 'PENDING',
    `attempts` INTEGER NOT NULL DEFAULT 0,
    `lastError` VARCHAR(500) NULL,
    `sentAt` DATETIME(3) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    INDEX `AllotmentNotificationJob_status_scheduledAt_idx`(`status`, `scheduledAt`),
    INDEX `AllotmentNotificationJob_offerId_status_idx`(`offerId`, `status`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `AllotmentLookupAttempt` (
    `id` VARCHAR(191) NOT NULL,
    `staffId` VARCHAR(191) NOT NULL,
    `ipHash` CHAR(64) NOT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `AllotmentLookupAttempt_staffId_createdAt_idx`(`staffId`, `createdAt`),
    INDEX `AllotmentLookupAttempt_ipHash_createdAt_idx`(`ipHash`, `createdAt`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `CustomerOtpChallenge` (
    `id` VARCHAR(191) NOT NULL,
    `offerId` VARCHAR(191) NOT NULL,
    `phoneHash` CHAR(64) NOT NULL,
    `codeHash` CHAR(64) NOT NULL,
    `ipHash` CHAR(64) NULL,
    `expiresAt` DATETIME(3) NOT NULL,
    `attempts` INTEGER NOT NULL DEFAULT 0,
    `maxAttempts` INTEGER NOT NULL DEFAULT 3,
    `verifiedAt` DATETIME(3) NULL,
    `consumedAt` DATETIME(3) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `CustomerOtpChallenge_offerId_phoneHash_createdAt_idx`(`offerId`, `phoneHash`, `createdAt`),
    INDEX `CustomerOtpChallenge_expiresAt_verifiedAt_idx`(`expiresAt`, `verifiedAt`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `ProjectSettings` ADD CONSTRAINT `ProjectSettings_projectId_fkey` FOREIGN KEY (`projectId`) REFERENCES `Project`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `ProjectSettings` ADD CONSTRAINT `ProjectSettings_updatedById_fkey` FOREIGN KEY (`updatedById`) REFERENCES `StaffUser`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `ProjectStaffAccess` ADD CONSTRAINT `ProjectStaffAccess_projectId_fkey` FOREIGN KEY (`projectId`) REFERENCES `Project`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `ProjectStaffAccess` ADD CONSTRAINT `ProjectStaffAccess_staffId_fkey` FOREIGN KEY (`staffId`) REFERENCES `StaffUser`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `AuditLog` ADD CONSTRAINT `AuditLog_projectId_fkey` FOREIGN KEY (`projectId`) REFERENCES `Project`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `AuditLog` ADD CONSTRAINT `AuditLog_actorId_fkey` FOREIGN KEY (`actorId`) REFERENCES `StaffUser`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `DiscountOption` ADD CONSTRAINT `DiscountOption_projectId_fkey` FOREIGN KEY (`projectId`) REFERENCES `Project`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `ProjectPaymentPlan` ADD CONSTRAINT `ProjectPaymentPlan_projectId_fkey` FOREIGN KEY (`projectId`) REFERENCES `Project`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `PromoCode` ADD CONSTRAINT `PromoCode_projectId_fkey` FOREIGN KEY (`projectId`) REFERENCES `Project`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `CostSheet` ADD CONSTRAINT `CostSheet_offerId_fkey` FOREIGN KEY (`offerId`) REFERENCES `Offer`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `CostSheet` ADD CONSTRAINT `CostSheet_createdById_fkey` FOREIGN KEY (`createdById`) REFERENCES `StaffUser`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `CostSheet` ADD CONSTRAINT `CostSheet_approvedById_fkey` FOREIGN KEY (`approvedById`) REFERENCES `StaffUser`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `CostSheetLine` ADD CONSTRAINT `CostSheetLine_costSheetId_fkey` FOREIGN KEY (`costSheetId`) REFERENCES `CostSheet`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `CustomerLink` ADD CONSTRAINT `CustomerLink_offerId_fkey` FOREIGN KEY (`offerId`) REFERENCES `Offer`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `CustomerLink` ADD CONSTRAINT `CustomerLink_costSheetId_fkey` FOREIGN KEY (`costSheetId`) REFERENCES `CostSheet`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `CustomerLink` ADD CONSTRAINT `CustomerLink_createdById_fkey` FOREIGN KEY (`createdById`) REFERENCES `StaffUser`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `BookingApplicant` ADD CONSTRAINT `BookingApplicant_offerId_fkey` FOREIGN KEY (`offerId`) REFERENCES `Offer`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `BookingApplicant` ADD CONSTRAINT `BookingApplicant_customerId_fkey` FOREIGN KEY (`customerId`) REFERENCES `Customer`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `KycDocument` ADD CONSTRAINT `KycDocument_applicantId_fkey` FOREIGN KEY (`applicantId`) REFERENCES `BookingApplicant`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `ConsentRecord` ADD CONSTRAINT `ConsentRecord_offerId_fkey` FOREIGN KEY (`offerId`) REFERENCES `Offer`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `ConsentRecord` ADD CONSTRAINT `ConsentRecord_applicantId_fkey` FOREIGN KEY (`applicantId`) REFERENCES `BookingApplicant`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `ConsentRecord` ADD CONSTRAINT `ConsentRecord_customerLinkId_fkey` FOREIGN KEY (`customerLinkId`) REFERENCES `CustomerLink`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `ConsentRecord` ADD CONSTRAINT `ConsentRecord_costSheetId_fkey` FOREIGN KEY (`costSheetId`) REFERENCES `CostSheet`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `OfferPayment` ADD CONSTRAINT `OfferPayment_offerId_fkey` FOREIGN KEY (`offerId`) REFERENCES `Offer`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `OfferPayment` ADD CONSTRAINT `OfferPayment_enteredById_fkey` FOREIGN KEY (`enteredById`) REFERENCES `StaffUser`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `OfferPayment` ADD CONSTRAINT `OfferPayment_verifiedById_fkey` FOREIGN KEY (`verifiedById`) REFERENCES `StaffUser`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `AllotmentNotificationJob` ADD CONSTRAINT `AllotmentNotificationJob_offerId_fkey` FOREIGN KEY (`offerId`) REFERENCES `Offer`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `AllotmentLookupAttempt` ADD CONSTRAINT `AllotmentLookupAttempt_staffId_fkey` FOREIGN KEY (`staffId`) REFERENCES `StaffUser`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `CustomerOtpChallenge` ADD CONSTRAINT `CustomerOtpChallenge_offerId_fkey` FOREIGN KEY (`offerId`) REFERENCES `Offer`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- Keep audit history append-only at the database layer (unsupported on TiDB Serverless/Starter).
-- CREATE TRIGGER `AuditLog_prevent_update`
-- BEFORE UPDATE ON `AuditLog`
-- FOR EACH ROW
-- SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'AuditLog is append-only';
--
-- CREATE TRIGGER `AuditLog_prevent_delete`
-- BEFORE DELETE ON `AuditLog`
-- FOR EACH ROW
-- SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'AuditLog is append-only';
