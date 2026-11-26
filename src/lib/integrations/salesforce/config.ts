const requiredEnv = (name: string): string => {
  const value = process.env[name];

  if (!value) {
    throw new Error(`Missing Salesforce environment variable: ${name}`);
  }

  return value;
};

export const salesforceConfig = {
  clientId: requiredEnv("SF_CLIENT_ID"),
  clientSecret: requiredEnv("SF_CLIENT_SECRET"),
  loginUrl: requiredEnv("SF_LOGIN_URL"),
  callbackUrl: requiredEnv("SF_CALLBACK_URL"),
  apiVersion: requiredEnv("SF_API_VERSION"),
};