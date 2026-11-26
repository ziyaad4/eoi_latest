export type RefreshFailureDisposition = "reauthorize" | "retry";

export function classifyRefreshHttpFailure(status: number): RefreshFailureDisposition {
  // OAuth invalid-grant/unauthorized responses usually indicate a revoked or invalid refresh token.
  if (status === 400 || status === 401) return "reauthorize";
  // Rate limits, server failures, and unexpected statuses should not erase a healthy connection.
  return "retry";
}

export function refreshFailureMessage(status: number): string {
  return status === 400 || status === 401
    ? "Salesforce refresh credentials were rejected. Reconnect Salesforce to recover."
    : `Salesforce token refresh temporarily failed (HTTP ${status}). Retry later.`;
}
