ALTER TABLE `InventoryHold`
  ADD COLUMN `approvalRequestId` VARCHAR(191) NULL;

ALTER TABLE `InventoryHold`
  ADD UNIQUE INDEX `InventoryHold_approvalRequestId_key` (`approvalRequestId`);

ALTER TABLE `InventoryHold`
  ADD CONSTRAINT `InventoryHold_approvalRequestId_fkey`
  FOREIGN KEY (`approvalRequestId`) REFERENCES `ApprovalRequest`(`id`)
  ON DELETE SET NULL ON UPDATE CASCADE;
