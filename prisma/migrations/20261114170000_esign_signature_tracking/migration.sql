-- AlterTable
ALTER TABLE `consentrecord` ADD COLUMN `signatureName` VARCHAR(191) NULL,
    ADD COLUMN `signatureProvider` VARCHAR(64) NULL,
    ADD COLUMN `signatureReference` VARCHAR(191) NULL,
    ADD COLUMN `signatureStatus` VARCHAR(32) NOT NULL DEFAULT 'NOT_STARTED',
    ADD COLUMN `signedAt` DATETIME(3) NULL;

-- AlterTable
ALTER TABLE `projectsettings` MODIFY `salesManagerHoldMaxMinutes` INTEGER NOT NULL DEFAULT 4320;

-- CreateIndex
CREATE UNIQUE INDEX `ConsentRecord_signatureReference_key` ON `ConsentRecord`(`signatureReference`);
