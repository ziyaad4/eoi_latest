/*
  Warnings:

  - A unique constraint covering the columns `[connectionKey]` on the table `SalesforceIntegration` will be added. If there are existing duplicate values, this will fail.

*/
-- AlterTable
ALTER TABLE `salesforceintegration` ADD COLUMN `connectionKey` VARCHAR(32) NOT NULL DEFAULT 'primary';

-- CreateIndex
CREATE UNIQUE INDEX `SalesforceIntegration_connectionKey_key` ON `SalesforceIntegration`(`connectionKey`);
