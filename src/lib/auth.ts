import {betterAuth} from  "better-auth";
import { prismaAdapter } from "better-auth/adapters/prisma";
import { phoneNumber } from "better-auth/plugins";
import { prisma } from "./prisma";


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

    ...(process.env.NODE_ENV === "development"
        ? {
            trustedOrigins: [
                "http://localhost:*",
                "http://127.0.0.1:*",
                "http://192.168.*:*",
                "http://10.*:*",
                "https://*.trycloudflare.com",
            ],
        }
        : {}),

    plugins: [phoneNumber({
    expiresIn: 600,
    allowedAttempts: 3,
    sendOTP: ({ phoneNumber, code }) => {
      console.log(`[LOCAL OTP] ${phoneNumber}: ${code}`);
    },
  }),
],
});