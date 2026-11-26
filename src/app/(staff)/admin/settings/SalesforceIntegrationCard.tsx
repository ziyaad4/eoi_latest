"use client";

import { useCallback, useEffect, useState } from "react";

type SalesforceStatus = {
  connected: boolean;
  status: "CONNECTED" | "DISCONNECTED" | "ERROR";
  organizationId?: string;
  instanceUrl?: string;
  lastConnectedAt?: string | null;
  lastRefreshedAt?: string | null;
  lastError?: string | null;
  message?: string;
  queueSummary?: { pending: number; succeeded: number; failed: number };
};

type ActionResult = {
  success: boolean;
  message: string;
  checkedAt: string;
  lastRefreshedAt?: string;
};

export default function SalesforceIntegrationCard() {
  const [data, setData] = useState<SalesforceStatus | null>(null);
  const [loading, setLoading] = useState(true);
  const [disconnecting, setDisconnecting] = useState(false);
  const [testing, setTesting] = useState(false);
  const [refreshTesting, setRefreshTesting] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [syncMessage, setSyncMessage] = useState("");
  const [testResult, setTestResult] = useState<ActionResult | null>(null);
  const [refreshResult, setRefreshResult] = useState<ActionResult | null>(null);
  const [error, setError] = useState("");

  const loadStatus = useCallback(async () => {
    setError("");
    try {
      const response = await fetch("/api/integrations/salesforce/status", {
        cache: "no-store",
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Failed to load Salesforce status");
      setData(result);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to load Salesforce status");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadStatus();
  }, [loadStatus]);

  const handleDisconnect = async () => {
    if (!window.confirm("Disconnect Salesforce? The saved connection tokens will be cleared.")) return;
    setDisconnecting(true);
    setError("");
    setTestResult(null);
    setRefreshResult(null);
    try {
      const response = await fetch("/api/integrations/salesforce/disconnect", { method: "DELETE" });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Failed to disconnect Salesforce");
      await loadStatus();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to disconnect Salesforce");
    } finally {
      setDisconnecting(false);
    }
  };

  const handleTestConnection = async () => {
    setTesting(true);
    setError("");
    setTestResult(null);
    setRefreshResult(null);
    try {
      const response = await fetch("/api/integrations/salesforce/test", { cache: "no-store" });
      const result = await response.json();
      if (!response.ok || !result.success) throw new Error(result.message || "Salesforce connection test failed");
      setTestResult(result);
      await loadStatus();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Salesforce connection test failed");
    } finally {
      setTesting(false);
    }
  };

  const handleRefreshTokenTest = async () => {
    if (!window.confirm("Run an explicit Salesforce refresh-token test? This will request a new access token and save any rotated refresh token encrypted. It will not modify Salesforce CRM records.")) return;
    setRefreshTesting(true);
    setError("");
    setRefreshResult(null);
    setTestResult(null);
    try {
      const response = await fetch("/api/integrations/salesforce/refresh-test", {
        method: "POST",
        cache: "no-store",
      });
      const result = await response.json();
      if (!response.ok || !result.success) throw new Error(result.message || "Refresh-token test failed");
      setRefreshResult(result);
      await loadStatus();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Refresh-token test failed");
      await loadStatus();
    } finally {
      setRefreshTesting(false);
    }
  };

  const handleSyncAll = async (backfill: boolean, force = false) => {
    setSyncing(true);
    setError("");
    setSyncMessage("");
    try {
      const response = await fetch("/api/integrations/salesforce/sync", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ backfill, force }),
      });
      const result = await response.json();
      if (!response.ok || !result.success) throw new Error(result.message || "Salesforce sync failed");
      setSyncMessage(result.message);
      await loadStatus();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Salesforce sync failed");
    } finally {
      setSyncing(false);
    }
  };

  const busy = testing || refreshTesting || disconnecting || syncing;

  return (
    <section className="data-section" aria-labelledby="salesforce-integration-heading">
      <div className="staff-section-header">
        <h2 id="salesforce-integration-heading">Salesforce integration</h2>
        <span className="field-hint">Bi-directional CRM synchronization and OAuth health</span>
      </div>

      {loading ? (
        <div className="admin-form-card" style={{ marginTop: 14 }}>
          <p className="field-hint">Loading Salesforce connection status…</p>
        </div>
      ) : (
        <div className="admin-form-card sf-integration-card" style={{ marginTop: 14 }}>
          <div className="sf-header-banner">
            <div className="sf-header-brand">
              <div className="sf-cloud-badge" aria-hidden="true">
                <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M17.5 19H9a7 7 0 1 1 6.71-9h1.79a4.5 4.5 0 1 1 0 9Z" />
                </svg>
              </div>
              <div>
                <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
                  <h3>Salesforce CRM</h3>
                  {data?.connected ? (
                    <span className="badge badge-success">Connected</span>
                  ) : (
                    <span className="badge badge-danger">Disconnected</span>
                  )}
                </div>
                <p className="field-hint" style={{ marginTop: 2 }}>
                  {data?.connected
                    ? "Syncs Projects, Units, Contacts, Enquiries, EOIs, Offers, Payments, Cost Sheets, Applicants, and Staff Users."
                    : "Connect your Salesforce organization to enable CRM synchronization."}
                </p>
              </div>
            </div>

            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={() => void loadStatus()}
              disabled={loading || busy}
            >
              ↻ Refresh status
            </button>
          </div>

          {data?.connected && (
            <div className="sf-meta-panel">
              <dl className="kv">
                {data.organizationId && (
                  <div>
                    <dt>Organization ID</dt>
                    <dd style={{ fontFamily: "var(--font-mono)", fontSize: "0.85rem" }}>
                      {data.organizationId}
                    </dd>
                  </div>
                )}
                {data.instanceUrl && (
                  <div>
                    <dt>Salesforce Instance</dt>
                    <dd>
                      <a
                        href={data.instanceUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="sf-instance-link"
                      >
                        {data.instanceUrl.replace(/^https?:\/\//, "")} ↗
                      </a>
                    </dd>
                  </div>
                )}
                {data.lastConnectedAt && (
                  <div>
                    <dt>Last connected</dt>
                    <dd>{new Date(data.lastConnectedAt).toLocaleString("en-IN", { timeZone: "Asia/Kolkata" })}</dd>
                  </div>
                )}
                {data.lastRefreshedAt && (
                  <div>
                    <dt>Last token refresh</dt>
                    <dd>{new Date(data.lastRefreshedAt).toLocaleString("en-IN", { timeZone: "Asia/Kolkata" })}</dd>
                  </div>
                )}
              </dl>

              {data.queueSummary && (
                <div className="sf-queue-bar">
                  <span className="kv-label">CRM sync queue</span>
                  <div className="sf-queue-pills">
                    <span className="badge badge-success">{data.queueSummary.succeeded} Synced</span>
                    <span className="badge badge-warning">{data.queueSummary.pending} Pending</span>
                    <span className="badge badge-danger">{data.queueSummary.failed} Failed</span>
                  </div>
                </div>
              )}
            </div>
          )}

          {syncMessage && <p className="alert alert-success" role="status">{syncMessage}</p>}
          {data?.lastError && <p className="alert alert-danger" role="alert">{data.lastError}</p>}
          {error && <p className="alert alert-danger" role="alert">{error}</p>}
          {testResult && (
            <p className="alert alert-success" role="status">
              {testResult.message} (checked {new Date(testResult.checkedAt).toLocaleString("en-IN", { timeZone: "Asia/Kolkata" })})
            </p>
          )}
          {refreshResult && (
            <p className="alert alert-success" role="status">
              {refreshResult.message} (refreshed{" "}
              {refreshResult.lastRefreshedAt
                ? new Date(refreshResult.lastRefreshedAt).toLocaleString("en-IN", { timeZone: "Asia/Kolkata" })
                : new Date(refreshResult.checkedAt).toLocaleString("en-IN", { timeZone: "Asia/Kolkata" })}
              )
            </p>
          )}

          <div className="sf-actions-bar">
            {data?.connected ? (
              <>
                <div className="sf-action-group">
                  <button
                    type="button"
                    className="btn btn-sm"
                    onClick={() => void handleSyncAll(true, false)}
                    disabled={busy}
                    aria-busy={syncing || undefined}
                  >
                    {syncing ? "Syncing…" : "Sync New & Updated CRM Data"}
                  </button>
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    onClick={() => void handleSyncAll(false)}
                    disabled={busy}
                  >
                    Flush Sync Queue
                  </button>
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    onClick={() => void handleSyncAll(false, true)}
                    disabled={busy}
                  >
                    Force Re-Sync All
                  </button>
                </div>

                <div className="sf-action-group">
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    onClick={handleTestConnection}
                    disabled={busy}
                    aria-busy={testing || undefined}
                  >
                    {testing ? "Testing API…" : "Test API"}
                  </button>
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    onClick={handleRefreshTokenTest}
                    disabled={busy}
                    aria-busy={refreshTesting || undefined}
                  >
                    {refreshTesting ? "Refreshing…" : "Test Refresh Token"}
                  </button>
                  <button
                    type="button"
                    className="btn btn-danger btn-sm"
                    onClick={handleDisconnect}
                    disabled={busy}
                    aria-busy={disconnecting || undefined}
                  >
                    {disconnecting ? "Disconnecting…" : "Disconnect"}
                  </button>
                </div>
              </>
            ) : (
              <div className="sf-action-group">
                <a href="/api/integrations/salesforce/connect" className="btn btn-sm">
                  Connect Salesforce
                </a>
              </div>
            )}
          </div>
        </div>
      )}
    </section>
  );
}
