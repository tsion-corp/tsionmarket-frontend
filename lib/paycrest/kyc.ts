// Checks for the customer KYC Paycrest requires on an onramp order. Paycrest
// validates these itself; checking first saves the user a failed round trip.
import { corridorFor } from "./corridors";
import type { PaycrestIdType } from "./types";

/** True when an ISO date of birth (YYYY-MM-DD) is at least 18 years before `today`. */
export function isAdult(birthDate: string, today = new Date()): boolean {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(birthDate);
  if (!match) return false;
  const [year, month, day] = [Number(match[1]), Number(match[2]), Number(match[3])];
  const eighteenth = new Date(year + 18, month - 1, day);
  return eighteenth.getTime() <= today.getTime();
}

/** True when the identity document fits the corridor's rules. */
export function isValidIdNumber(
  currency: string,
  idType: PaycrestIdType,
  idNumber: string
): boolean {
  const corridor = corridorFor(currency);
  if (!corridor || !corridor.idTypes.includes(idType)) return false;
  if (currency === "NGN") return /^\d{11}$/.test(idNumber);
  return /^[A-Za-z0-9-]{4,32}$/.test(idNumber);
}

/** Normalize a local or international phone number to E.164 for a corridor. */
export function normalizeCorridorPhone(currency: string, raw: string): string | null {
  const corridor = corridorFor(currency);
  if (!corridor || !corridor.phoneCountryCode) return null;
  const cleaned = raw.trim().replace(/[\s()-]/g, "");
  const digits = cleaned.replace(/^\+/, "");
  const prefix = corridor.phoneCountryCode;
  if (!/^\d+$/.test(digits)) return null;
  if (currency === "KES") {
    let local = digits;
    if (new RegExp(`^0[17]\\d{8}$`).test(local)) local = `${prefix}${local.slice(1)}`;
    else if (!new RegExp(`^${prefix}[17]\\d{8}$`).test(local)) return null;
    return `+${local}`;
  }
  if (digits.startsWith(prefix) && digits.length >= 9) return `+${digits}`;
  if (digits.startsWith("0") && digits.length >= 9) return `+${prefix}${digits.slice(1)}`;
  return null;
}
