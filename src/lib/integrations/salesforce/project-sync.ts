import { processSalesforceSyncBatch } from "./sync-processor";
export async function processSalesforceProjectSyncBatch(batchSize = 10) {
  return processSalesforceSyncBatch(batchSize, "PROJECT");
}
