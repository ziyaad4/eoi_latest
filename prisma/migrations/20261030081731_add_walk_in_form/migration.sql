-- CreateTable
CREATE TABLE `WalkInForm` (
    `id` VARCHAR(191) NOT NULL,
    `enquiryId` VARCHAR(191) NOT NULL,
    `professionWithCompany` VARCHAR(191) NULL,
    `dateOfBirth` DATETIME(3) NULL,
    `age` INTEGER NULL,
    `address` TEXT NULL,
    `pinCode` VARCHAR(10) NULL,
    `city` VARCHAR(100) NULL,
    `state` VARCHAR(100) NULL,
    `nriAlternativeMobile` VARCHAR(20) NULL,
    `internationalMarket` VARCHAR(50) NULL,
    `investmentAmount` DECIMAL(12, 2) NULL,
    `purposeOfBuying` TEXT NULL,
    `possessionTimeline` VARCHAR(191) NULL,
    `realEstateType` VARCHAR(100) NULL,
    `typology` VARCHAR(100) NULL,
    `otherLocations` TEXT NULL,
    `status` ENUM('DRAFT', 'COMPLETED') NOT NULL DEFAULT 'DRAFT',
    `completedAt` DATETIME(3) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    UNIQUE INDEX `WalkInForm_enquiryId_key`(`enquiryId`),
    INDEX `WalkInForm_status_idx`(`status`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `WalkInForm` ADD CONSTRAINT `WalkInForm_enquiryId_fkey` FOREIGN KEY (`enquiryId`) REFERENCES `Enquiry`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;
