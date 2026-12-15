import { formatUnits, groupDecimal } from "./amounts";
import type { PaycrestIdType } from "./types";

/**
 * Paycrest's active fiat corridors and the KYC/config each one needs.
 * Availability of each direction is live data from Paycrest (/markets);
 * this file only holds the static country and document rules.
 */
export interface PaycrestCorridorConfig {
  code: string;
  countryCode: string;
  countryName: string;
  symbol: string;
  decimals: number;
  idTypes: readonly PaycrestIdType[];
  /** Paycrest pushes a mobile payment prompt for KES on-ramp. */
  phoneRequired?: boolean;
  phoneCountryCode?: string;
}

export const PAYCREST_CORRIDORS: Record<string, PaycrestCorridorConfig> = {
  NGN: {
    code: "NGN",
    countryCode: "NG",
    countryName: "Nigeria",
    symbol: "₦",
    decimals: 2,
    idTypes: ["BVN", "nationalID"],
  },
  KES: {
    code: "KES",
    countryCode: "KE",
    countryName: "Kenya",
    symbol: "KSh",
    decimals: 2,
    idTypes: ["nationalID", "passport", "driverLicense"],
    phoneRequired: true,
    phoneCountryCode: "254",
  },
  UGX: {
    code: "UGX",
    countryCode: "UG",
    countryName: "Uganda",
    symbol: "USh",
    decimals: 2,
    idTypes: ["nationalID", "passport", "driverLicense"],
  },
  TZS: {
    code: "TZS",
    countryCode: "TZ",
    countryName: "Tanzania",
    symbol: "TSh",
    decimals: 2,
    idTypes: ["nationalID", "passport", "driverLicense"],
  },
  GHS: {
    code: "GHS",
    countryCode: "GH",
    countryName: "Ghana",
    symbol: "GH¢",
    decimals: 2,
    idTypes: ["nationalID", "passport", "driverLicense"],
  },
  RWF: {
    code: "RWF",
    countryCode: "RW",
    countryName: "Rwanda",
    symbol: "FRw",
    decimals: 2,
    idTypes: ["nationalID", "passport", "driverLicense"],
  },
  ZMW: {
    code: "ZMW",
    countryCode: "ZM",
    countryName: "Zambia",
    symbol: "ZK",
    decimals: 2,
    idTypes: ["nationalID", "passport", "driverLicense"],
  },
};

export const PAYCREST_CURRENCY_CODES = Object.keys(PAYCREST_CORRIDORS);

export function corridorFor(code: string): PaycrestCorridorConfig | undefined {
  return PAYCREST_CORRIDORS[code.toUpperCase()];
}

export function defaultIdType(currency: string): PaycrestIdType {
  return corridorFor(currency)?.idTypes[0] ?? "BVN";
}

export function idTypeLabel(currency: string, idType: PaycrestIdType): string {
  if (currency === "NGN") return idType === "BVN" ? "BVN" : "NIN";
  if (idType === "nationalID") return "National ID";
  if (idType === "driverLicense") return "Driver's licence";
  if (idType === "passport") return "Passport";
  return idType;
}

export interface PaycrestCorridorAvailability {
  code: string;
  name: string;
  symbol: string;
  decimals: number;
  onramp: boolean;
  offramp: boolean;
}

/** Format a decimal fiat string with the corridor's symbol. */
export function formatFiatText(amount: string, currency: string): string {
  const corridor = corridorFor(currency);
  return `${corridor?.symbol ?? currency}${groupDecimal(amount)}`;
}

/** Format fiat base units with the corridor's symbol and decimals. */
export function formatFiatUnits(units: bigint, currency: string): string {
  const corridor = corridorFor(currency) ?? PAYCREST_CORRIDORS.NGN;
  return `${corridor.symbol}${groupDecimal(formatUnits(units, corridor.decimals))}`;
}
