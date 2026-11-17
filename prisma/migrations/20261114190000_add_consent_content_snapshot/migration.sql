-- Preserve the exact policy wording accepted or presented for signing.
ALTER TABLE `ConsentRecord` ADD COLUMN `policyContent` LONGTEXT NULL;
