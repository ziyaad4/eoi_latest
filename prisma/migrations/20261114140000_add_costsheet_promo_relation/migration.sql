-- AlterTable
ALTER TABLE `costsheet` ADD COLUMN `promoCodeId` VARCHAR(191) NULL;

-- AddForeignKey
ALTER TABLE `CostSheet` ADD CONSTRAINT `CostSheet_promoCodeId_fkey` FOREIGN KEY (`promoCodeId`) REFERENCES `PromoCode`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;
