export interface WardOption {
  number: number;
  id: string;
  label: string;
  zone: string;
}

const ZONE_HINTS = [
  "North Central Zone",
  "Old City Heritage Zone",
  "Market & Commercial Zone",
  "New Bhopal & MP Nagar Zone",
  "Kolar & South Residential Zone",
  "East Industrial & BHEL Zone",
  "Lakeside & Arera Zone",
  "Outer Ring & Corridor Zone",
];

/**
 * Ward list (Ward 1 to Ward 85).
 * Replace this file or swap with a municipal registry feed later without changing UI or API contracts.
 */
export const WARDS: WardOption[] = Array.from({ length: 85 }, (_, index) => {
  const num = index + 1;
  const zone = ZONE_HINTS[Math.floor(index / 11) % ZONE_HINTS.length];
  return {
    number: num,
    id: `ward-${num}`,
    label: `Ward ${num}`,
    zone,
  };
});

export const VALID_WARD_LABELS = new Set<string>(WARDS.map((w) => w.label));
