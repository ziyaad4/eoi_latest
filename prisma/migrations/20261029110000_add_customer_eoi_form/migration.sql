-- Add customer-facing EOI form fields. All changes are additive.
ALTER TABLE `EOI`
  ADD COLUMN `customerFormToken` VARCHAR(64) NULL,
  ADD COLUMN `alternateEmail` VARCHAR(191) NULL,
  ADD COLUMN `alternateMobile` VARCHAR(20) NULL,
  ADD COLUMN `preferredUnitType` VARCHAR(100) NULL,
  ADD COLUMN `termsAcceptedAt` DATETIME(3) NULL,
  ADD COLUMN `termsVersion` VARCHAR(64) NULL;

CREATE UNIQUE INDEX `EOI_customerFormToken_key` ON `EOI`(`customerFormToken`);
