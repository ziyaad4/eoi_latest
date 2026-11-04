-- AlterTable
ALTER TABLE `enquiry` ADD COLUMN `taggedById` VARCHAR(191) NULL;

-- CreateIndex
CREATE INDEX `Enquiry_taggedById_createdAt_idx` ON `Enquiry`(`taggedById`, `createdAt`);

-- AddForeignKey
ALTER TABLE `Enquiry` ADD CONSTRAINT `Enquiry_taggedById_fkey` FOREIGN KEY (`taggedById`) REFERENCES `StaffUser`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;
