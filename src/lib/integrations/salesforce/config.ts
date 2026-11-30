const optionalEnv = (name: string) => {
  const value = process.env[name]?.trim();
  return value ? value : undefined;
};

export const salesforceConfig = {
  get clientId() {
    return optionalEnv("SF_CLIENT_ID") ?? "";
  },
  get clientSecret() {
    return optionalEnv("SF_CLIENT_SECRET") ?? "";
  },
  get loginUrl() {
    return optionalEnv("SF_LOGIN_URL") ?? "https://login.salesforce.com";
  },
  get callbackUrl() {
    return optionalEnv("SF_CALLBACK_URL") ?? "";
  },
  get apiVersion() {
    return optionalEnv("SF_API_VERSION") ?? "v68.0";
  },
  get isConfigured() {
    return Boolean(
      optionalEnv("SF_CLIENT_ID") &&
        optionalEnv("SF_CLIENT_SECRET") &&
        optionalEnv("SF_CALLBACK_URL"),
    );
  },
};

export function assertSalesforceConfigured() {
  if (!salesforceConfig.clientId) {
    throw new Error("Missing Salesforce environment variable: SF_CLIENT_ID");
  }
  if (!salesforceConfig.clientSecret) {
    throw new Error("Missing Salesforce environment variable: SF_CLIENT_SECRET");
  }
  if (!salesforceConfig.callbackUrl) {
    throw new Error("Missing Salesforce environment variable: SF_CALLBACK_URL");
  }
}