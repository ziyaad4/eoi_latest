import { timingSafeEqual } from "node:crypto";

export function isAuthorizedCronRequest(authorizationHeader: string | null, secret: string | undefined) {
  if (!secret || !authorizationHeader) return false;
  const match = /^Bearer\s+(.+)$/i.exec(authorizationHeader.trim());
  const supplied = match?.[1]?.trim() ?? "";
  if (!supplied) return false;
  const expectedBytes = Buffer.from(secret);
  const suppliedBytes = Buffer.from(supplied);
  return expectedBytes.length === suppliedBytes.length && timingSafeEqual(expectedBytes, suppliedBytes);
}
