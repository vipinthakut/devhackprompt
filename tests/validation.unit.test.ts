import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  maskIndianMobile,
  normalizeIndianMobile,
  sanitizePlainText,
  validateComplaintPayload,
  validateField,
} from "@/lib/complaintValidation";

describe("Complaint Validation & Input Hygiene (src/lib/complaintValidation.ts)", () => {
  it("normalizes Indian mobile numbers including +91 / 91 prefixes", () => {
    assert.equal(normalizeIndianMobile("+91 98765-43210"), "9876543210");
    assert.equal(normalizeIndianMobile("919876543210"), "9876543210");
    assert.equal(normalizeIndianMobile("9876543210999"), "9876543210");
  });

  it("masks 10-digit Indian mobile numbers without leaking middle digits", () => {
    assert.equal(maskIndianMobile("9876543210"), "98XXXXXX10");
    assert.equal(maskIndianMobile("12"), "XXXXXXXXXX");
  });

  it("accepts a complete valid complaint payload and strips embedded HTML", () => {
    const result = validateComplaintPayload({
      name: "<b>Ananya Sharma</b>",
      mobile: "9876543210",
      area: "MP Nagar Zone II, near Jyoti Talkies",
      ward: "Ward 45",
      category: "Road / Pothole",
      description:
        "Deep crater on the main market road causing two-wheeler accidents every evening.",
    });

    assert.equal(result.valid, true);
    assert.deepEqual(result.errors, {});
    assert.equal(result.sanitized.name, "Ananya Sharma");
    assert.equal(result.sanitized.mobile, "9876543210");
  });

  it("rejects invalid Indian mobile prefixes, out-of-range wards, unknown categories, and short descriptions", () => {
    assert.ok(validateField("name", "A"));
    assert.ok(validateField("name", "X".repeat(61)));
    assert.ok(validateField("mobile", "5876543210")); // must start with 6-9
    assert.ok(validateField("mobile", "987654321")); // only 9 digits
    assert.ok(validateField("area", "X"));
    assert.ok(validateField("ward", "Ward 0"));
    assert.ok(validateField("ward", "Ward 86"));
    assert.ok(validateField("ward", "Ward 1; DROP TABLE complaints;--"));
    assert.ok(validateField("category", "Unknown Category"));
    assert.ok(validateField("description", "Too short"));
    assert.ok(validateField("description", "D".repeat(501)));
  });

  it("sanitizes log injection and XSS characters via shared sanitizePlainText", () => {
    const cleaned = sanitizePlainText("Ward 45\r\n<script>x()</script>", 40);
    assert.equal(cleaned.includes("\r"), false);
    assert.equal(cleaned.includes("\n"), false);
    assert.equal(cleaned.includes("<"), false);
  });
});
