-- DropForeignKey
ALTER TABLE `offerpayment` DROP FOREIGN KEY `OfferPayment_enteredById_fkey`;

-- DropIndex
DROP INDEX `OfferPayment_enteredById_fkey` ON `offerpayment`;

-- AlterTable
ALTER TABLE `offerpayment` MODIFY `enteredById` VARCHAR(191) NULL;

-- AddForeignKey
ALTER TABLE `OfferPayment` ADD CONSTRAINT `OfferPayment_enteredById_fkey` FOREIGN KEY (`enteredById`) REFERENCES `StaffUser`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;
