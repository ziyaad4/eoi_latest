-- Allotment foundation: allow Offers to originate from EOI or Direct Allotment.
-- Existing Offers are backfilled from their EOI before the new required context columns are enforced.

ALTER TABLE `StaffUser`
  MODIFY `role` ENUM('SALES_EXECUTIVE', 'FINANCE', 'SALES_MANAGER', 'SITE_HEAD', 'ADMIN', 'GRE') NOT NULL DEFAULT 'SALES_EXECUTIVE';

ALTER TABLE `Offer`
  ADD COLUMN `enquiryId` VARCHAR(191) NULL,
  ADD COLUMN `customerId` VARCHAR(191) NULL,
  ADD COLUMN `projectId` VARCHAR(191) NULL;

UPDATE `Offer` AS o
INNER JOIN `EOI` AS e ON e.`id` = o.`eoiId`
SET
  o.`enquiryId` = e.`enquiryId`,
  o.`customerId` = e.`customerId`,
  o.`projectId` = e.`projectId`;

ALTER TABLE `Offer`
  MODIFY `eoiId` VARCHAR(191) NULL,
  ADD INDEX `Offer_enquiryId_status_idx` (`enquiryId`, `status`);

ALTER TABLE `Offer`
  MODIFY `projectId` VARCHAR(191) NOT NULL;

ALTER TABLE `Offer`
  ADD INDEX `Offer_projectId_status_idx` (`projectId`, `status`);

ALTER TABLE `Offer`
  MODIFY `customerId` VARCHAR(191) NOT NULL;

ALTER TABLE `Offer`
  ADD INDEX `Offer_customerId_createdAt_idx` (`customerId`, `createdAt`);

ALTER TABLE `Offer`
  ADD CONSTRAINT `Offer_enquiryId_fkey` FOREIGN KEY (`enquiryId`) REFERENCES `Enquiry`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE,
  ADD CONSTRAINT `Offer_customerId_fkey` FOREIGN KEY (`customerId`) REFERENCES `Customer`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE,
  ADD CONSTRAINT `Offer_projectId_fkey` FOREIGN KEY (`projectId`) REFERENCES `Project`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE `InventoryHold`
  MODIFY `eoiId` VARCHAR(191) NULL,
  MODIFY `expiresAt` DATETIME(3) NULL,
  MODIFY `status` ENUM('PENDING_APPROVAL', 'ACTIVE', 'EXPIRED', 'RELEASED', 'CONVERTED') NOT NULL DEFAULT 'ACTIVE';

ALTER TABLE `InventoryHold`
  ADD COLUMN `offerId` VARCHAR(191) NULL,
  ADD COLUMN `holdType` ENUM('DISCUSSION', 'MANAGEMENT', 'SALES_MANAGER') NOT NULL DEFAULT 'DISCUSSION',
  ADD COLUMN `requestedById` VARCHAR(191) NULL,
  ADD COLUMN `approvedById` VARCHAR(191) NULL;

ALTER TABLE `InventoryHold`
  ADD INDEX `InventoryHold_offerId_status_idx` (`offerId`, `status`);

ALTER TABLE `InventoryHold`
  ADD INDEX `InventoryHold_holdType_status_expiresAt_idx` (`holdType`, `status`, `expiresAt`);

ALTER TABLE `InventoryHold`
  ADD INDEX `InventoryHold_requestedById_status_idx` (`requestedById`, `status`);

ALTER TABLE `InventoryHold`
  ADD CONSTRAINT `InventoryHold_offerId_fkey` FOREIGN KEY (`offerId`) REFERENCES `Offer`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE,
  ADD CONSTRAINT `InventoryHold_requestedById_fkey` FOREIGN KEY (`requestedById`) REFERENCES `StaffUser`(`id`) ON DELETE SET NULL ON UPDATE CASCADE,
  ADD CONSTRAINT `InventoryHold_approvedById_fkey` FOREIGN KEY (`approvedById`) REFERENCES `StaffUser`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;
