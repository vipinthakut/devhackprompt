import { VALID_WARD_LABELS } from "@/data/wards";

export const ISSUE_CATEGORIES = [
  "Garbage",
  "Road / Pothole",
  "Drainage",
  "Water supply",
  "Streetlight",
  "Other",
] as const;

export type IssueCategory = (typeof ISSUE_CATEGORIES)[number];

export const VALID_ISSUE_CATEGORIES = new Set<string>(ISSUE_CATEGORIES);

export const MAX_PHOTO_BYTES = 5 * 1024 * 1024; // 5 MB
export const ALLOWED_PHOTO_MIMES = new Set(["image/jpeg", "image/png"]);

export interface ComplaintFormFields {
  name: string;
  mobile: string;
  area: string;
  ward: string;
  category: string;
  description: string;
}

export type ComplaintFieldErrors = Partial<
  Record<keyof ComplaintFormFields | "photo", string>
>;

/**
 * Strips HTML tags, control chars, and zero-width characters to protect against XSS and log injection.
 */
export function sanitizePlainText(input: string, maxLength: number): string {
  return input
    .replace(/<[^>]*>/g, "")
    .replace(/[\u0000-\u001F\u007F-\u009F\u200B-\u200D\uFEFF]/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, maxLength);
}

/**
 * Keeps only digits for a 10-digit Indian mobile number.
 */
export function normalizeIndianMobile(input: string): string {
  const digits = input.replace(/\D/g, "");
  if (digits.length === 12 && digits.startsWith("91")) {
    return digits.slice(2);
  }
  return digits.slice(0, 10);
}

/**
 * Masks a 10-digit Indian mobile number as 98XXXXXX21.
 */
export function maskIndianMobile(mobile10: string): string {
  const digits = mobile10.replace(/\D/g, "");
  if (digits.length < 4) return "XXXXXXXXXX";
  return `${digits.slice(0, 2)}XXXXXX${digits.slice(-2)}`;
}

export function validateField(
  field: keyof ComplaintFormFields,
  rawValue: string
): string | null {
  switch (field) {
    case "name": {
      const clean = sanitizePlainText(rawValue, 120);
      if (!clean) return "Enter your full name.";
      if (clean.length < 2) return "Full name must be at least 2 characters.";
      if (clean.length > 60) return "Full name must be 60 characters or fewer.";
      return null;
    }
    case "mobile": {
      const digits = rawValue.replace(/\D/g, "");
      if (!digits) return "Enter your 10-digit mobile number.";
      if (!/^[6-9]\d{9}$/.test(digits)) {
        return "Enter a valid 10-digit Indian mobile number starting with 6–9.";
      }
      return null;
    }
    case "area": {
      const clean = sanitizePlainText(rawValue, 160);
      if (!clean) return "Enter your area or locality.";
      if (clean.length < 2) return "Area / locality must be at least 2 characters.";
      if (clean.length > 120) return "Area / locality must be 120 characters or fewer.";
      return null;
    }
    case "ward": {
      const clean = sanitizePlainText(rawValue, 40);
      if (!clean) return "Select a ward from the list (Ward 1 to Ward 85).";
      if (!VALID_WARD_LABELS.has(clean)) {
        return "Choose a valid ward between Ward 1 and Ward 85.";
      }
      return null;
    }
    case "category": {
      const clean = sanitizePlainText(rawValue, 40);
      if (!clean || !VALID_ISSUE_CATEGORIES.has(clean)) {
        return "Select an issue category.";
      }
      return null;
    }
    case "description": {
      const clean = sanitizePlainText(rawValue, 1000);
      if (!clean) return "Describe the civic problem in your ward.";
      if (clean.length < 20) {
        return `Please write at least 20 characters (${20 - clean.length} more needed).`;
      }
      if (clean.length > 500) {
        return "Problem statement must be 500 characters or fewer.";
      }
      return null;
    }
  }
}

export function validateComplaintPayload(fields: ComplaintFormFields): {
  valid: boolean;
  errors: ComplaintFieldErrors;
  sanitized: ComplaintFormFields;
} {
  const sanitized: ComplaintFormFields = {
    name: sanitizePlainText(fields.name, 60),
    mobile: normalizeIndianMobile(fields.mobile),
    area: sanitizePlainText(fields.area, 120),
    ward: sanitizePlainText(fields.ward, 40),
    category: sanitizePlainText(fields.category, 40),
    description: sanitizePlainText(fields.description, 500),
  };

  const errors: ComplaintFieldErrors = {};
  const keys: (keyof ComplaintFormFields)[] = [
    "name",
    "mobile",
    "area",
    "ward",
    "category",
    "description",
  ];

  for (const key of keys) {
    // Validate raw lengths for upper-bound checking before truncation
    const err = validateField(key, key === "mobile" ? fields.mobile : fields[key]);
    if (err) {
      errors[key] = err;
    }
  }

  return {
    valid: Object.keys(errors).length === 0,
    errors,
    sanitized,
  };
}
