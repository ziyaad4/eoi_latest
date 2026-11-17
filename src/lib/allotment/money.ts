export function rupeesToPaise(value: string | number | { toString(): string }) {
  const raw = String(value).trim();
  const match = /^(\d+)(?:\.(\d{1,2}))?$/.exec(raw);
  if (!match) throw new RangeError("Invalid rupee amount");
  return BigInt(match[1]) * 100n + BigInt((match[2] ?? "").padEnd(2, "0"));
}
