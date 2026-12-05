import {betterAuth} from  "better-auth";
import { prismaAdapter } from "better-auth/adapters/prisma";
import { phoneNumber } from "better-auth/plugins";
import { prisma } from "./prisma";

const vercelPreviewOrigins = [
    process.env.BETTER_AUTH_URL,
    process.env.NEXT_PUBLIC_APP_URL,
    process.env.VERCEL_URL ? `https://${process.env.VERCEL_URL}` : undefined,
    process.env.VERCEL_PROJECT_PRODUCTION_URL
        ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}`
        : undefined,
    ...(process.env.TRUSTED_ORIGINS
        ? process.env.TRUSTED_ORIGINS.split(",").map((origin) => origin.trim()).filter(Boolean)
        : []),
].filter((origin): origin is string => Boolean(origin));

export const auth = betterAuth({
    database: prismaAdapter(prisma, {
        provider: "mysql",
    }),

    user:{
        modelName: "staffUser",
        fields: {
            name: "fullName",
            email: "authEmail",
            emailVerified: "emailVerified",
            image: "image",
        },
    },

    session: {
        modelName: "session",
    },

    account: {
        modelName: "account",
    },

    verification: {
        modelName : "verification"
    },

    trustedOrigins: [
        ...vercelPreviewOrigins,
        ...(process.env.NODE_ENV === "development"
            ? [
                "http://localhost:*",
                "http://127.0.0.1:*",
                "http://192.168.*:*",
                "http://10.*:*",
                "https://*.trycloudflare.com",
            ]
            : []),
    ],

    plugins: [phoneNumber({
    expiresIn: 600,
    allowedAttempts: 3,
    signUpOnVerification: {
      getTempEmail: (phoneNumber) => {
        const digits = phoneNumber.replace(/\D/g, "") || "user";
        return `${digits}@phone.local`;
      },
      getTempName: (phoneNumber) => `Staff ${phoneNumber}`,
    },
    sendOTP: ({ phoneNumber, code }) => {
      console.log(`[LOCAL OTP] ${phoneNumber}: ${code}`);
    },
    verifyOTP: ({ code }) => code === "123456",
  }),
],
});