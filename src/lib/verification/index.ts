export {
  MAX_OTP_ATTEMPTS,
  OTP_LIFETIME_MS,
  SESSION_LIFETIME_MS,
  createOtp,
  decodeSignedPayload,
  encodeSignedPayload,
  hashOtp,
  isVerificationChallenge,
  isVerificationSession,
  mobileMatches,
  normalizeMobile,
  otpMatches,
} from "./customer-verification";

export {
  clearVerification,
  clearVerificationChallenge,
  clearVerificationSession,
  getVerificationChallenge,
  getVerificationSession,
  makeVerificationSession,
  setVerificationChallenge,
  setVerificationSession,
} from "./cookies";

export type {
  VerificationChallenge,
  VerificationPurpose,
  VerificationSession,
} from "./customer-verification";
