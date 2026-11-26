ALTER TABLE `KycCase`
  ADD COLUMN `eoiNameAtVerification` VARCHAR(191) NULL,
  ADD COLUMN `nameReconciliationStatus` VARCHAR(24) NULL,
  ADD COLUMN `nameReconciledAt` DATETIME(3) NULL;

ALTER TABLE `KycVerification`
  ADD COLUMN `verifiedName` VARCHAR(191) NULL,
  ADD COLUMN `verifiedDateOfBirth` DATETIME(3) NULL;
