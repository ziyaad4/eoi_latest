-- AlterTable
ALTER TABLE `Payment`
    ADD COLUMN `instrumentType` ENUM('CHEQUE', 'DEMAND_DRAFT') NULL,
    ADD COLUMN `instrumentNumber` VARCHAR(100) NULL,
    ADD COLUMN `instrumentBank` VARCHAR(191) NULL,
    ADD COLUMN `instrumentDate` DATETIME(3) NULL;
