-- AlterTable
ALTER TABLE `customer` ADD COLUMN `residenceType` ENUM('LOCAL', 'NRI', 'OUTSTATION') NULL;

-- AlterTable
ALTER TABLE `enquiry` ADD COLUMN `attendingSmId` VARCHAR(191) NULL,
    ADD COLUMN `customerSourceType` ENUM('DIRECT', 'PARTNER', 'REFERENCE') NULL,
    ADD COLUMN `lastOtpTaggedAt` DATETIME(3) NULL,
    ADD COLUMN `sourceDetails` VARCHAR(500) NULL;

-- AddForeignKey
ALTER TABLE `Enquiry` ADD CONSTRAINT `Enquiry_attendingSmId_fkey` FOREIGN KEY (`attendingSmId`) REFERENCES `StaffUser`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;
