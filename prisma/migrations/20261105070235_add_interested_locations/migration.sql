-- CreateTable
CREATE TABLE `InterestedLocation` (
    `id` VARCHAR(191) NOT NULL,
    `name` VARCHAR(191) NOT NULL,
    `city` VARCHAR(100) NOT NULL,
    `state` VARCHAR(100) NOT NULL,
    `isActive` BOOLEAN NOT NULL DEFAULT true,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    INDEX `InterestedLocation_isActive_idx`(`isActive`),
    UNIQUE INDEX `InterestedLocation_name_city_state_key`(`name`, `city`, `state`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `WalkInFormLocation` (
    `id` VARCHAR(191) NOT NULL,
    `walkInFormId` VARCHAR(191) NOT NULL,
    `locationId` VARCHAR(191) NOT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `WalkInFormLocation_locationId_idx`(`locationId`),
    UNIQUE INDEX `WalkInFormLocation_walkInFormId_locationId_key`(`walkInFormId`, `locationId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `WalkInFormLocation` ADD CONSTRAINT `WalkInFormLocation_walkInFormId_fkey` FOREIGN KEY (`walkInFormId`) REFERENCES `WalkInForm`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `WalkInFormLocation` ADD CONSTRAINT `WalkInFormLocation_locationId_fkey` FOREIGN KEY (`locationId`) REFERENCES `InterestedLocation`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;
