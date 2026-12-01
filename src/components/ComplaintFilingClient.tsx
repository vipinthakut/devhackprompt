"use client";

import React, { useEffect, useId, useMemo, useRef, useState } from "react";
import { WARDS, WardOption } from "@/data/wards";
import {
  ALLOWED_PHOTO_MIMES,
  ComplaintFieldErrors,
  ComplaintFormFields,
  ISSUE_CATEGORIES,
  MAX_PHOTO_BYTES,
  normalizeIndianMobile,
  validateComplaintPayload,
  validateField,
} from "@/lib/complaintValidation";
import type {
  ComplaintStatus,
  PublicComplaintRecord,
} from "@/lib/complaintTypes";
import { SiteHeader } from "@/components/SiteHeader";
import { PhoneLoginModal } from "@/components/PhoneLoginModal";

interface RepeatCheckState {
  checking: boolean;
  isRepeat: boolean;
  linkedClosedId: string | null;
  closedAt: string | null;
  closingRemark: string | null;
}

const INITIAL_FIELDS: ComplaintFormFields = {
  name: "",
  mobile: "",
  area: "",
  ward: "",
  category: "",
  description: "",
};

const CM_HELPLINE_PORTAL_URL = "https://cmhelpline.mp.gov.in/";
const STATUS_STEPS: ComplaintStatus[] = ["Received", "In progress", "Closed"];

function formatReadableDate(iso: string | null): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
}

export function ComplaintFilingClient() {
  const listboxId = useId();

  // Wards loaded from GET /api/wards (Ward 1..85)
  const [wards, setWards] = useState<WardOption[]>(WARDS);
  const [wardQuery, setWardQuery] = useState("");
  const [wardDropdownOpen, setWardDropdownOpen] = useState(false);
  const [highlightedWardIdx, setHighlightedWardIdx] = useState(0);

  // Form fields & inline validation errors
  const [fields, setFields] = useState<ComplaintFormFields>(INITIAL_FIELDS);
  const [errors, setErrors] = useState<ComplaintFieldErrors>({});
  const [touched, setTouched] = useState<
    Partial<Record<keyof ComplaintFormFields, boolean>>
  >({});

  // Optional photo state
  const [photoFile, setPhotoFile] = useState<File | null>(null);
  const [photoPreview, setPhotoPreview] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const wardWrapRef = useRef<HTMLDivElement | null>(null);
  const nameInputRef = useRef<HTMLInputElement | null>(null);

  // Repeat warning (30-day closed match)
  const [repeatCheck, setRepeatCheck] = useState<RepeatCheckState>({
    checking: false,
    isRepeat: false,
    linkedClosedId: null,
    closedAt: null,
    closingRemark: null,
  });

  // Submission state
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [duplicateTrackingId, setDuplicateTrackingId] = useState<string | null>(
    null
  );
  const [submittedComplaint, setSubmittedComplaint] =
    useState<PublicComplaintRecord | null>(null);
  const [copiedId, setCopiedId] = useState(false);

  // Track your complaint state
  const [trackInput, setTrackInput] = useState("");
  const [trackingBusy, setTrackingBusy] = useState(false);
  const [trackError, setTrackError] = useState<string | null>(null);
  const [trackedRecord, setTrackedRecord] =
    useState<PublicComplaintRecord | null>(null);
  const [copied181Script, setCopied181Script] = useState(false);

  // Load ward list from /api/wards
  useEffect(() => {
    let cancelled = false;
    fetch("/api/wards")
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { wards?: WardOption[] } | null) => {
        if (!cancelled && data && Array.isArray(data.wards) && data.wards.length > 0) {
          setWards(data.wards);
        }
      })
      .catch(() => {
        // Fallback already initialized from WARDS
      });
    return () => {
      cancelled = true;
    };
  }, []);

  // Close ward dropdown on outside click
  useEffect(() => {
    const handleOutsideClick = (event: MouseEvent) => {
      if (
        wardWrapRef.current &&
        !wardWrapRef.current.contains(event.target as Node)
      ) {
        setWardDropdownOpen(false);
      }
    };
    document.addEventListener("mousedown", handleOutsideClick);
    return () => document.removeEventListener("mousedown", handleOutsideClick);
  }, []);

  // Clean up object URL for photo preview
  useEffect(() => {
    return () => {
      if (photoPreview) URL.revokeObjectURL(photoPreview);
    };
  }, [photoPreview]);

  // Live 30-day repeat check whenever both ward and category are selected
  useEffect(() => {
    if (!fields.ward || !fields.category) {
      setRepeatCheck({
        checking: false,
        isRepeat: false,
        linkedClosedId: null,
        closedAt: null,
        closingRemark: null,
      });
      return;
    }

    const controller = new AbortController();
    setRepeatCheck((prev) => ({ ...prev, checking: true }));

    const qs = new URLSearchParams({
      ward: fields.ward,
      category: fields.category,
    });

    fetch(`/api/complaints?${qs.toString()}`, { signal: controller.signal })
      .then((res) => (res.ok ? res.json() : null))
      .then(
        (
          data: {
            is_repeat_candidate?: boolean;
            linked_closed_complaint_id?: string | null;
            closed_at?: string | null;
            closing_remark?: string | null;
          } | null
        ) => {
          if (!data) return;
          setRepeatCheck({
            checking: false,
            isRepeat: Boolean(data.is_repeat_candidate),
            linkedClosedId: data.linked_closed_complaint_id ?? null,
            closedAt: data.closed_at ?? null,
            closingRemark: data.closing_remark ?? null,
          });
        }
      )
      .catch((err) => {
        if ((err as Error).name !== "AbortError") {
          setRepeatCheck({
            checking: false,
            isRepeat: false,
            linkedClosedId: null,
            closedAt: null,
            closingRemark: null,
          });
        }
      });

    return () => controller.abort();
  }, [fields.ward, fields.category]);

  const filteredWards = useMemo(() => {
    const q = wardQuery.trim().toLowerCase();
    if (!q) return wards;
    return wards.filter(
      (w) =>
        w.label.toLowerCase().includes(q) ||
        String(w.number) === q ||
        w.zone.toLowerCase().includes(q)
    );
  }, [wards, wardQuery]);

  const handleFieldChange = (
    field: keyof ComplaintFormFields,
    value: string
  ) => {
    const nextValue =
      field === "mobile" ? normalizeIndianMobile(value) : value;

    setFields((prev) => ({ ...prev, [field]: nextValue }));
    setSubmitError(null);
    setDuplicateTrackingId(null);

    if (touched[field]) {
      const err = validateField(field, nextValue);
      setErrors((prev) => ({ ...prev, [field]: err ?? undefined }));
    }
  };

  const handleFieldBlur = (field: keyof ComplaintFormFields) => {
    setTouched((prev) => ({ ...prev, [field]: true }));
    const err = validateField(field, fields[field]);
    setErrors((prev) => ({ ...prev, [field]: err ?? undefined }));
  };

  const selectWardOption = (option: WardOption) => {
    setFields((prev) => ({ ...prev, ward: option.label }));
    setWardQuery(option.label);
    setWardDropdownOpen(false);
    setTouched((prev) => ({ ...prev, ward: true }));
    setErrors((prev) => ({ ...prev, ward: undefined }));
    setSubmitError(null);
    setDuplicateTrackingId(null);
  };

  const handleWardInputChange = (value: string) => {
    setWardQuery(value);
    setWardDropdownOpen(true);
    setHighlightedWardIdx(0);

    // Match exact ward label if user typed it completely
    const exactMatch = wards.find(
      (w) => w.label.toLowerCase() === value.trim().toLowerCase()
    );
    const nextWard = exactMatch ? exactMatch.label : "";
    setFields((prev) => ({ ...prev, ward: nextWard }));

    if (touched.ward) {
      const err = validateField("ward", nextWard);
      setErrors((prev) => ({ ...prev, ward: err ?? undefined }));
    }
  };

  const handleWardKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setWardDropdownOpen(true);
      setHighlightedWardIdx((prev) =>
        filteredWards.length === 0 ? 0 : (prev + 1) % filteredWards.length
      );
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setWardDropdownOpen(true);
      setHighlightedWardIdx((prev) =>
        filteredWards.length === 0
          ? 0
          : prev <= 0
          ? filteredWards.length - 1
          : prev - 1
      );
    } else if (e.key === "Enter" && wardDropdownOpen) {
      if (filteredWards[highlightedWardIdx]) {
        e.preventDefault();
        selectWardOption(filteredWards[highlightedWardIdx]);
      }
    } else if (e.key === "Escape") {
      setWardDropdownOpen(false);
    }
  };

  const handlePhotoChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0] ?? null;
    if (!file) {
      if (photoPreview) URL.revokeObjectURL(photoPreview);
      setPhotoFile(null);
      setPhotoPreview(null);
      setErrors((prev) => ({ ...prev, photo: undefined }));
      return;
    }

    if (!ALLOWED_PHOTO_MIMES.has(file.type)) {
      setErrors((prev) => ({
        ...prev,
        photo: "Only JPG and PNG images are supported.",
      }));
      if (fileInputRef.current) fileInputRef.current.value = "";
      return;
    }

    if (file.size > MAX_PHOTO_BYTES) {
      setErrors((prev) => ({
        ...prev,
        photo: "Photo exceeds the 5 MB limit. Please choose a smaller image.",
      }));
      if (fileInputRef.current) fileInputRef.current.value = "";
      return;
    }

    if (photoPreview) URL.revokeObjectURL(photoPreview);
    setPhotoFile(file);
    setPhotoPreview(URL.createObjectURL(file));
    setErrors((prev) => ({ ...prev, photo: undefined }));
  };

  const handleRemovePhoto = () => {
    if (photoPreview) URL.revokeObjectURL(photoPreview);
    setPhotoFile(null);
    setPhotoPreview(null);
    setErrors((prev) => ({ ...prev, photo: undefined }));
    if (fileInputRef.current) fileInputRef.current.value = "";
  };

  const handleSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setSubmitError(null);
    setDuplicateTrackingId(null);

    // Mark all fields touched and run client validation
    setTouched({
      name: true,
      mobile: true,
      area: true,
      ward: true,
      category: true,
      description: true,
    });

    const check = validateComplaintPayload(fields);
    if (!check.valid || errors.photo) {
      setErrors((prev) => ({ ...check.errors, photo: prev.photo }));
      return;
    }

    setSubmitting(true);
    try {
      const formData = new FormData();
      formData.append("name", check.sanitized.name);
      formData.append("mobile", check.sanitized.mobile);
      formData.append("area", check.sanitized.area);
      formData.append("ward", check.sanitized.ward);
      formData.append("category", check.sanitized.category);
      formData.append("description", check.sanitized.description);
      if (photoFile) {
        formData.append("photo", photoFile);
      }

      const response = await fetch("/api/complaints", {
        method: "POST",
        body: formData,
      });

      const payload = (await response.json()) as {
        complaint?: PublicComplaintRecord;
        error?: string;
        errors?: ComplaintFieldErrors;
        existing_tracking_id?: string;
      };

      if (!response.ok) {
        if (payload.errors) {
          setErrors(payload.errors);
        }
        if (payload.existing_tracking_id) {
          setDuplicateTrackingId(payload.existing_tracking_id);
        }
        setSubmitError(
          payload.error || "Could not submit your complaint. Please try again."
        );
        return;
      }

      if (payload.complaint) {
        setSubmittedComplaint(payload.complaint);
        setCopiedId(false);
      }
    } catch {
      setSubmitError(
        "Network error while submitting your complaint. Please check your connection and try again."
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleCopyTrackingId = async () => {
    if (!submittedComplaint) return;
    try {
      await navigator.clipboard.writeText(submittedComplaint.tracking_id);
      setCopiedId(true);
      window.setTimeout(() => setCopiedId(false), 2500);
    } catch {
      setCopiedId(false);
    }
  };

  const handleFileAnother = () => {
    setSubmittedComplaint(null);
    setFields(INITIAL_FIELDS);
    setWardQuery("");
    setErrors({});
    setTouched({});
    setSubmitError(null);
    setDuplicateTrackingId(null);
    handleRemovePhoto();
    setRepeatCheck({
      checking: false,
      isRepeat: false,
      linkedClosedId: null,
      closedAt: null,
      closingRemark: null,
    });
    window.setTimeout(() => nameInputRef.current?.focus(), 60);
  };

  const runTrackingLookup = async (rawId: string) => {
    const cleanId = rawId.trim().toUpperCase();
    setTrackError(null);
    setTrackedRecord(null);

    if (!cleanId) {
      setTrackError("Enter your tracking ID (for example GT-20261117-2208).");
      return;
    }

    setTrackingBusy(true);
    try {
      const res = await fetch(
        `/api/complaints/${encodeURIComponent(cleanId)}`
      );
      const data = (await res.json()) as {
        complaint?: PublicComplaintRecord;
        error?: string;
      };
      if (!res.ok || !data.complaint) {
        setTrackError(
          data.error || "No complaint found for that tracking ID."
        );
        return;
      }
      setTrackedRecord(data.complaint);
    } catch {
      setTrackError("Unable to reach status service. Please try again.");
    } finally {
      setTrackingBusy(false);
    }
  };

  const handleTrackSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    await runTrackingLookup(trackInput);
  };

  const descLength = fields.description.trim().length;
  const activeDescCounterClass =
    descLength > 500 || (touched.description && descLength < 20)
      ? "gt-counter-error"
      : descLength >= 20
      ? "gt-counter-ok"
      : "";

  const currentStatusIndex = trackedRecord
    ? Math.max(0, STATUS_STEPS.indexOf(trackedRecord.status))
    : -1;

  return (
    <div className="pc-root">
      <div className="pc-wrap">
        <SiteHeader />

        <main id="main-content" className="gt-complaint-main">
          {/* Page Header Banner — Strictly One H1 */}
          <section className="gt-complaint-hero">
            <span className="pc-pill pc-pill-blue">GROUNDTRUTH CITIZEN INTAKE</span>
            <h1>Report a problem in your ward</h1>
            <p>
              Submit a civic complaint in under a minute. Every report receives
              a tracking ID and is cross-checked against complaints marked
              closed in the last 30 days for the same ward and issue.
            </p>
          </section>

          <div className="gt-complaint-layout">
            {/* Primary Column: Complaint Form or Success Screen */}
            <section
              className="gt-card"
              aria-labelledby="gt-form-heading"
            >
              {submittedComplaint ? (
                <div
                  className="gt-success-panel"
                  role="status"
                  aria-live="polite"
                >
                  <div className="gt-tick-wrap" aria-hidden="true">
                    <svg
                      viewBox="0 0 56 56"
                      className="gt-tick-svg"
                      focusable="false"
                    >
                      <circle
                        cx="28"
                        cy="28"
                        r="25"
                        className="gt-tick-circle"
                      />
                      <path
                        d="M17 29.2l7.2 7.2L39.5 21"
                        className="gt-tick-check"
                      />
                    </svg>
                  </div>

                  <h2 id="gt-form-heading" className="gt-success-title">
                    Complaint submitted successfully
                  </h2>
                  <p className="gt-success-sub">
                    Save your tracking ID below to monitor progress and verify
                    that the ground repair holds.
                  </p>

                  <div className="gt-tracking-box">
                    <div>
                      <span className="gt-tracking-label">Tracking ID</span>
                      <strong className="gt-tracking-code">
                        {submittedComplaint.tracking_id}
                      </strong>
                    </div>
                    <button
                      type="button"
                      className="pc-btn pc-primary pc-btn-sm gt-copy-btn"
                      onClick={handleCopyTrackingId}
                    >
                      {copiedId ? "Copied!" : "Copy ID"}
                    </button>
                  </div>

                  {submittedComplaint.is_repeat_candidate && (
                    <div className="gt-repeat-notice gt-repeat-success">
                      <strong>Repeat verification linked</strong>
                      <p>
                        Marked as a 30-day repeat candidate linked to closed
                        complaint{" "}
                        <b>{submittedComplaint.linked_closed_complaint_id}</b>.
                      </p>
                    </div>
                  )}

                  <div className="gt-sla-box">
                    <strong>10-Day No-Response Auto-Escalation Active</strong>
                    <p>
                      If no response is recorded within 10 days, an automatic
                      alert goes to Officer Gmail (
                      <b>{submittedComplaint.officer_gmail}</b>) and your
                      complaint escalates directly to{" "}
                      <b>CM Helpline {submittedComplaint.cm_helpline_number}</b>.
                    </p>
                  </div>

                  <dl className="gt-summary-grid">
                    <div>
                      <dt>Status</dt>
                      <dd>
                        <span className="gt-status-pill status-received">
                          {submittedComplaint.status}
                        </span>
                      </dd>
                    </div>
                    <div>
                      <dt>Ward</dt>
                      <dd>{submittedComplaint.ward}</dd>
                    </div>
                    <div>
                      <dt>Issue category</dt>
                      <dd>{submittedComplaint.category}</dd>
                    </div>
                    <div>
                      <dt>Area / locality</dt>
                      <dd>{submittedComplaint.area}</dd>
                    </div>
                    <div>
                      <dt>Masked mobile</dt>
                      <dd>{submittedComplaint.mobile_masked}</dd>
                    </div>
                    <div>
                      <dt>Submitted on</dt>
                      <dd>{formatReadableDate(submittedComplaint.created_at)}</dd>
                    </div>
                  </dl>

                  {submittedComplaint.photo_url && (
                    <div className="gt-success-photo">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={submittedComplaint.photo_url}
                        alt="Uploaded complaint evidence"
                      />
                    </div>
                  )}

                  <div className="gt-success-actions">
                    <button
                      type="button"
                      className="pc-btn pc-primary"
                      onClick={handleFileAnother}
                    >
                      File another complaint
                    </button>
                    <button
                      type="button"
                      className="pc-btn pc-ghost"
                      onClick={() => {
                        setTrackInput(submittedComplaint.tracking_id);
                        void runTrackingLookup(submittedComplaint.tracking_id);
                      }}
                    >
                      View in status tracker
                    </button>
                  </div>
                </div>
              ) : (
                <>
                  <div className="gt-card-head">
                    <h2 id="gt-form-heading">Complaint details</h2>
                    <p>
                      All fields are required unless marked optional. Your name
                      and mobile number are kept private and never published.
                    </p>
                  </div>

                  {submitError && (
                    <div className="gt-error-alert" role="alert">
                      <p>{submitError}</p>
                      {duplicateTrackingId && (
                        <button
                          type="button"
                          className="gt-inline-action"
                          onClick={() => {
                            setTrackInput(duplicateTrackingId);
                            void runTrackingLookup(duplicateTrackingId);
                          }}
                        >
                          Check status of {duplicateTrackingId} →
                        </button>
                      )}
                    </div>
                  )}

                  <form
                    onSubmit={handleSubmit}
                    noValidate
                    className="gt-form"
                  >
                    {/* 1. Full Name */}
                    <div className="gt-field">
                      <label htmlFor="gt-name" className="gt-label">
                        Full name <span aria-hidden="true">*</span>
                      </label>
                      <input
                        ref={nameInputRef}
                        id="gt-name"
                        name="name"
                        type="text"
                        required
                        minLength={2}
                        maxLength={60}
                        autoComplete="name"
                        value={fields.name}
                        onChange={(e) =>
                          handleFieldChange("name", e.target.value)
                        }
                        onBlur={() => handleFieldBlur("name")}
                        aria-invalid={Boolean(errors.name)}
                        aria-describedby={
                          errors.name ? "gt-name-error" : "gt-name-hint"
                        }
                        placeholder="e.g. Ananya Sharma"
                        className={`gt-input ${errors.name ? "is-invalid" : ""}`}
                      />
                      {errors.name ? (
                        <p id="gt-name-error" className="gt-field-error" role="alert">
                          {errors.name}
                        </p>
                      ) : (
                        <p id="gt-name-hint" className="gt-field-hint">
                          2–60 characters. Never displayed publicly.
                        </p>
                      )}
                    </div>

                    {/* 2. Mobile Number (+91 prefix) */}
                    <div className="gt-field">
                      <label htmlFor="gt-mobile" className="gt-label">
                        Mobile number <span aria-hidden="true">*</span>
                      </label>
                      <div
                        className={`gt-phone-group ${
                          errors.mobile ? "is-invalid" : ""
                        }`}
                      >
                        <span className="gt-phone-prefix" aria-hidden="true">
                          +91
                        </span>
                        <input
                          id="gt-mobile"
                          name="mobile"
                          type="tel"
                          required
                          inputMode="numeric"
                          pattern="[6-9][0-9]{9}"
                          maxLength={10}
                          autoComplete="tel-national"
                          value={fields.mobile}
                          onChange={(e) =>
                            handleFieldChange("mobile", e.target.value)
                          }
                          onBlur={() => handleFieldBlur("mobile")}
                          aria-invalid={Boolean(errors.mobile)}
                          aria-describedby={
                            errors.mobile ? "gt-mobile-error" : "gt-mobile-hint"
                          }
                          placeholder="9876543210"
                          className="gt-phone-input"
                        />
                      </div>
                      {errors.mobile ? (
                        <p
                          id="gt-mobile-error"
                          className="gt-field-error"
                          role="alert"
                        >
                          {errors.mobile}
                        </p>
                      ) : (
                        <p id="gt-mobile-hint" className="gt-field-hint">
                          10-digit Indian mobile starting with 6–9. Stored
                          encrypted and masked as 98XXXXXX21.
                        </p>
                      )}
                    </div>

                    {/* 3. Area / Locality */}
                    <div className="gt-field">
                      <label htmlFor="gt-area" className="gt-label">
                        Area / locality <span aria-hidden="true">*</span>
                      </label>
                      <input
                        id="gt-area"
                        name="area"
                        type="text"
                        required
                        maxLength={120}
                        value={fields.area}
                        onChange={(e) =>
                          handleFieldChange("area", e.target.value)
                        }
                        onBlur={() => handleFieldBlur("area")}
                        aria-invalid={Boolean(errors.area)}
                        aria-describedby={
                          errors.area ? "gt-area-error" : "gt-area-hint"
                        }
                        placeholder="e.g. MP Nagar Zone II, near Jyoti Talkies"
                        className={`gt-input ${errors.area ? "is-invalid" : ""}`}
                      />
                      {errors.area ? (
                        <p id="gt-area-error" className="gt-field-error" role="alert">
                          {errors.area}
                        </p>
                      ) : (
                        <p id="gt-area-hint" className="gt-field-hint">
                          Street name, colony, or nearby landmark.
                        </p>
                      )}
                    </div>

                    {/* 4. Ward (Searchable Combobox 1-85) & 5. Issue Category */}
                    <div className="gt-two-col">
                      <div className="gt-field" ref={wardWrapRef}>
                        <label htmlFor="gt-ward" className="gt-label">
                          Ward (1–85) <span aria-hidden="true">*</span>
                        </label>
                        <div className="gt-combobox-wrap">
                          <input
                            id="gt-ward"
                            name="ward"
                            type="text"
                            role="combobox"
                            aria-autocomplete="list"
                            aria-expanded={wardDropdownOpen}
                            aria-controls={listboxId}
                            aria-activedescendant={
                              wardDropdownOpen &&
                              filteredWards[highlightedWardIdx]
                                ? `gt-ward-opt-${filteredWards[highlightedWardIdx].number}`
                                : undefined
                            }
                            aria-invalid={Boolean(errors.ward)}
                            aria-describedby={
                              errors.ward ? "gt-ward-error" : "gt-ward-hint"
                            }
                            autoComplete="off"
                            value={wardQuery}
                            onFocus={() => setWardDropdownOpen(true)}
                            onChange={(e) =>
                              handleWardInputChange(e.target.value)
                            }
                            onKeyDown={handleWardKeyDown}
                            onBlur={() => {
                              // Allow option click before closing
                              window.setTimeout(() => {
                                setWardDropdownOpen(false);
                                handleFieldBlur("ward");
                              }, 150);
                            }}
                            placeholder="Search Ward 1 to Ward 85..."
                            className={`gt-input ${
                              errors.ward ? "is-invalid" : ""
                            }`}
                          />
                          <button
                            type="button"
                            className="gt-combo-toggle"
                            tabIndex={-1}
                            aria-label="Toggle ward list"
                            onMouseDown={(e) => {
                              e.preventDefault();
                              setWardDropdownOpen((open) => !open);
                            }}
                          >
                            ▾
                          </button>

                          {wardDropdownOpen && (
                            <ul
                              id={listboxId}
                              role="listbox"
                              aria-label="Municipal wards"
                              className="gt-ward-listbox"
                            >
                              {filteredWards.length === 0 ? (
                                <li className="gt-ward-empty">
                                  No matching ward found (Ward 1–Ward 85)
                                </li>
                              ) : (
                                filteredWards.map((item, idx) => {
                                  const selected = fields.ward === item.label;
                                  const highlighted =
                                    idx === highlightedWardIdx;
                                  return (
                                    <li
                                      key={item.id}
                                      id={`gt-ward-opt-${item.number}`}
                                      role="option"
                                      aria-selected={selected}
                                      className={`gt-ward-option ${
                                        selected ? "is-selected" : ""
                                      } ${highlighted ? "is-highlighted" : ""}`}
                                      onMouseDown={(e) => {
                                        e.preventDefault();
                                        selectWardOption(item);
                                      }}
                                      onMouseEnter={() =>
                                        setHighlightedWardIdx(idx)
                                      }
                                    >
                                      <strong>{item.label}</strong>
                                      <span>{item.zone}</span>
                                    </li>
                                  );
                                })
                              )}
                            </ul>
                          )}
                        </div>
                        {errors.ward ? (
                          <p
                            id="gt-ward-error"
                            className="gt-field-error"
                            role="alert"
                          >
                            {errors.ward}
                          </p>
                        ) : (
                          <p id="gt-ward-hint" className="gt-field-hint">
                            Type a ward number (e.g. 12 or 45) to filter.
                          </p>
                        )}
                      </div>

                      <div className="gt-field">
                        <label htmlFor="gt-category" className="gt-label">
                          Issue category <span aria-hidden="true">*</span>
                        </label>
                        <select
                          id="gt-category"
                          name="category"
                          required
                          value={fields.category}
                          onChange={(e) =>
                            handleFieldChange("category", e.target.value)
                          }
                          onBlur={() => handleFieldBlur("category")}
                          aria-invalid={Boolean(errors.category)}
                          aria-describedby={
                            errors.category
                              ? "gt-category-error"
                              : "gt-category-hint"
                          }
                          className={`gt-input ${
                            errors.category ? "is-invalid" : ""
                          }`}
                        >
                          <option value="">Select an issue category</option>
                          {ISSUE_CATEGORIES.map((cat) => (
                            <option key={cat} value={cat}>
                              {cat}
                            </option>
                          ))}
                        </select>
                        {errors.category ? (
                          <p
                            id="gt-category-error"
                            className="gt-field-error"
                            role="alert"
                          >
                            {errors.category}
                          </p>
                        ) : (
                          <p id="gt-category-hint" className="gt-field-hint">
                            Used to check recent 30-day closures in this ward.
                          </p>
                        )}
                      </div>
                    </div>

                    {/* Live 30-Day Repeat Warning Notice */}
                    {repeatCheck.isRepeat && (
                      <div
                        className="gt-repeat-notice"
                        role="status"
                        aria-live="polite"
                      >
                        <strong>Recent closure detected in {fields.ward}</strong>
                        <p>
                          A similar complaint was closed recently in this ward.
                          Your report helps us verify whether it was truly
                          fixed.
                        </p>
                        {repeatCheck.linkedClosedId && (
                          <span className="gt-repeat-meta">
                            Linked closed ticket: {repeatCheck.linkedClosedId}
                            {repeatCheck.closedAt
                              ? ` · Closed ${formatReadableDate(
                                  repeatCheck.closedAt
                                )}`
                              : ""}
                          </span>
                        )}
                      </div>
                    )}

                    {/* 6. Problem Statement (20–500 chars + live counter) */}
                    <div className="gt-field">
                      <div className="gt-label-row">
                        <label htmlFor="gt-description" className="gt-label">
                          Problem statement <span aria-hidden="true">*</span>
                        </label>
                        <span
                          className={`gt-char-counter ${activeDescCounterClass}`}
                          aria-live="polite"
                        >
                          {descLength} / 500
                        </span>
                      </div>
                      <textarea
                        id="gt-description"
                        name="description"
                        required
                        rows={4}
                        minLength={20}
                        maxLength={500}
                        value={fields.description}
                        onChange={(e) =>
                          handleFieldChange("description", e.target.value)
                        }
                        onBlur={() => handleFieldBlur("description")}
                        aria-invalid={Boolean(errors.description)}
                        aria-describedby={
                          errors.description
                            ? "gt-description-error"
                            : "gt-description-hint"
                        }
                        placeholder="Describe what is broken, exact location, and how long it has persisted..."
                        className={`gt-input gt-textarea ${
                          errors.description ? "is-invalid" : ""
                        }`}
                      />
                      {errors.description ? (
                        <p
                          id="gt-description-error"
                          className="gt-field-error"
                          role="alert"
                        >
                          {errors.description}
                        </p>
                      ) : (
                        <p id="gt-description-hint" className="gt-field-hint">
                          Minimum 20 characters, maximum 500 characters.
                        </p>
                      )}
                    </div>

                    {/* 7. Optional Photo Upload (1 image, max 5 MB, JPG/PNG, preview) */}
                    <div className="gt-field">
                      <label htmlFor="gt-photo" className="gt-label">
                        Photo evidence <span className="gt-optional">(Optional)</span>
                      </label>
                      <div className="gt-upload-box">
                        <input
                          ref={fileInputRef}
                          id="gt-photo"
                          name="photo"
                          type="file"
                          accept="image/jpeg,image/png"
                          onChange={handlePhotoChange}
                          aria-invalid={Boolean(errors.photo)}
                          aria-describedby={
                            errors.photo ? "gt-photo-error" : "gt-photo-hint"
                          }
                          className="gt-file-input"
                        />
                        {photoPreview && photoFile && (
                          <div className="gt-photo-preview">
                            {/* eslint-disable-next-line @next/next/no-img-element */}
                            <img
                              src={photoPreview}
                              alt="Selected civic issue photo preview"
                            />
                            <div className="gt-photo-meta">
                              <span>
                                <strong>{photoFile.name}</strong> (
                                {(photoFile.size / 1024).toFixed(0)} KB)
                              </span>
                              <button
                                type="button"
                                className="gt-remove-photo"
                                onClick={handleRemovePhoto}
                              >
                                Remove photo
                              </button>
                            </div>
                          </div>
                        )}
                      </div>
                      {errors.photo ? (
                        <p
                          id="gt-photo-error"
                          className="gt-field-error"
                          role="alert"
                        >
                          {errors.photo}
                        </p>
                      ) : (
                        <p id="gt-photo-hint" className="gt-field-hint">
                          One JPG or PNG image, up to 5 MB.
                        </p>
                      )}
                    </div>

                    {/* Privacy consent line above Submit */}
                    <p className="gt-consent-line">
                      We use your details only to process this complaint.
                    </p>

                    <button
                      type="submit"
                      disabled={submitting}
                      className="pc-btn pc-primary pc-full gt-submit-btn"
                    >
                      {submitting ? (
                        <span className="gt-spinner-row">
                          <span className="gt-spinner" aria-hidden="true" />
                          Submitting complaint...
                        </span>
                      ) : (
                        "Submit complaint"
                      )}
                    </button>
                  </form>
                </>
              )}
            </section>

            {/* Secondary Column: Track Your Complaint Box */}
            <aside
              className="gt-card gt-tracker-card"
              aria-labelledby="gt-tracker-heading"
            >
              <span className="pc-pill">STATUS CHECK</span>
              <h2 id="gt-tracker-heading">Track your complaint</h2>
              <p className="gt-tracker-intro">
                Enter your GroundTruth tracking ID to see whether your complaint
                is Received, In progress, or Closed.
              </p>

              <form
                onSubmit={handleTrackSubmit}
                noValidate
                className="gt-track-form"
              >
                <div className="gt-field">
                  <label htmlFor="gt-track-id" className="gt-label">
                    Tracking ID
                  </label>
                  <input
                    id="gt-track-id"
                    type="text"
                    value={trackInput}
                    onChange={(e) => {
                      setTrackInput(e.target.value);
                      setTrackError(null);
                    }}
                    aria-invalid={Boolean(trackError)}
                    aria-describedby={
                      trackError ? "gt-track-error" : "gt-track-hint"
                    }
                    placeholder="GT-20261201-XXXX"
                    className={`gt-input ${trackError ? "is-invalid" : ""}`}
                  />
                  {trackError ? (
                    <p id="gt-track-error" className="gt-field-error" role="alert">
                      {trackError}
                    </p>
                  ) : (
                    <p id="gt-track-hint" className="gt-field-hint">
                      Format: GT-YYYYMMDD-XXXX
                    </p>
                  )}
                </div>

                <button
                  type="submit"
                  disabled={trackingBusy}
                  className="pc-btn pc-ghost pc-full"
                >
                  {trackingBusy ? "Checking status..." : "Check status"}
                </button>
              </form>

              {trackedRecord && (
                <div
                  className="gt-track-result"
                  role="status"
                  aria-live="polite"
                >
                  <div className="gt-track-head">
                    <strong>{trackedRecord.tracking_id}</strong>
                    <span
                      className={`gt-status-pill status-${trackedRecord.status
                        .toLowerCase()
                        .replace(/\s+/g, "-")}`}
                    >
                      {trackedRecord.status}
                    </span>
                  </div>

                  {/* 3-Step Visual Progress */}
                  <ol className="gt-status-steps" aria-label="Complaint progress">
                    {STATUS_STEPS.map((step, index) => {
                      const done = index <= currentStatusIndex;
                      const current = index === currentStatusIndex;
                      return (
                        <li
                          key={step}
                          className={`gt-status-step ${done ? "is-done" : ""} ${
                            current ? "is-current" : ""
                          }`}
                        >
                          <span className="gt-step-dot" aria-hidden="true" />
                          <span>{step}</span>
                        </li>
                      );
                    })}
                  </ol>

                  <dl className="gt-track-details">
                    <div>
                      <dt>Ward</dt>
                      <dd>{trackedRecord.ward}</dd>
                    </div>
                    <div>
                      <dt>Category</dt>
                      <dd>{trackedRecord.category}</dd>
                    </div>
                    <div>
                      <dt>Area</dt>
                      <dd>{trackedRecord.area}</dd>
                    </div>
                    <div>
                      <dt>Registered mobile</dt>
                      <dd>{trackedRecord.mobile_masked}</dd>
                    </div>
                    <div>
                      <dt>Filed on</dt>
                      <dd>{formatReadableDate(trackedRecord.created_at)}</dd>
                    </div>
                    {trackedRecord.closed_at && (
                      <div>
                        <dt>Closed on</dt>
                        <dd>{formatReadableDate(trackedRecord.closed_at)}</dd>
                      </div>
                    )}
                  </dl>

                  {trackedRecord.closing_remark && (
                    <div className="gt-closing-note">
                      <strong>Closing remark</strong>
                      <p>{trackedRecord.closing_remark}</p>
                    </div>
                  )}

                  {trackedRecord.is_repeat_candidate && (
                    <div className="gt-repeat-badge">
                      Flagged as 30-day repeat candidate
                      {trackedRecord.linked_closed_complaint_id
                        ? ` (linked to ${trackedRecord.linked_closed_complaint_id})`
                        : ""}
                    </div>
                  )}

                  {trackedRecord.status !== "Closed" &&
                    (trackedRecord.escalated_10d ? (
                      <div className="gt-escalation-card" role="alert">
                        <strong>
                          10-Day No-Response Escalation Triggered (
                          {trackedRecord.days_pending} days pending)
                        </strong>
                        <p>
                          No response received within 10 days. An escalation
                          alert has been triggered for Officer Gmail (
                          <b>{trackedRecord.officer_gmail}</b>) and your
                          complaint is routed directly to{" "}
                          <b>CM Helpline {trackedRecord.cm_helpline_number}</b>.
                        </p>
                        {trackedRecord.cm_helpline_ref && (
                          <div className="gt-cm-ref">
                            CM Helpline 181 Ref:{" "}
                            <b>{trackedRecord.cm_helpline_ref}</b>
                          </div>
                        )}
                        <div className="gt-escalation-actions">
                          <a
                            href={`tel:${trackedRecord.cm_helpline_number}`}
                            className="pc-btn pc-primary pc-btn-sm"
                            style={{ textDecoration: "none" }}
                          >
                            Call CM Helpline 181
                          </a>
                          <a
                            href={CM_HELPLINE_PORTAL_URL}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="pc-btn pc-ghost pc-btn-sm"
                            style={{ textDecoration: "none" }}
                          >
                            CM Helpline 181 Portal →
                          </a>
                          <a
                            href={`mailto:${trackedRecord.officer_gmail}?subject=${encodeURIComponent(
                              `[URGENT 10-Day Overdue Alert] ${trackedRecord.tracking_id} (${trackedRecord.ward}) — Escalated to CM Helpline 181`
                            )}&body=${encodeURIComponent(
                              `Tracking ID: ${trackedRecord.tracking_id}\nCM Helpline 181 Ref: ${trackedRecord.cm_helpline_ref || "Pending"}\nWard: ${trackedRecord.ward}\nArea: ${trackedRecord.area}\nCategory: ${trackedRecord.category}\nDays Pending: ${trackedRecord.days_pending} days without response\n\nThis complaint has crossed the 10-day SLA limit and is being escalated to CM Helpline 181.`
                            )}`}
                            className="pc-btn pc-ghost pc-btn-sm"
                            style={{ textDecoration: "none" }}
                          >
                            Alert Officer Gmail
                          </a>
                          <button
                            type="button"
                            className="pc-btn pc-ghost pc-btn-sm"
                            onClick={async () => {
                              const summary = `GroundTruth Escalation (${trackedRecord.tracking_id}) | CM Helpline Ref: ${trackedRecord.cm_helpline_ref ?? "181"} | ${trackedRecord.ward} (${trackedRecord.area}) | Issue: ${trackedRecord.category} | Pending ${trackedRecord.days_pending} days with no ward response.`;
                              try {
                                await navigator.clipboard.writeText(summary);
                                setCopied181Script(true);
                                window.setTimeout(
                                  () => setCopied181Script(false),
                                  2400
                                );
                              } catch {
                                setCopied181Script(false);
                              }
                            }}
                          >
                            {copied181Script
                              ? "Copied 181 Details!"
                              : "Copy 181 Summary"}
                          </button>
                        </div>
                      </div>
                    ) : (
                      <div className="gt-sla-countdown">
                        <strong>10-Day Response SLA:</strong>{" "}
                        {trackedRecord.sla_days_remaining} day
                        {trackedRecord.sla_days_remaining === 1 ? "" : "s"}{" "}
                        remaining before auto-alert to Officer Gmail (
                        {trackedRecord.officer_gmail}) &amp; direct routing to{" "}
                        <b>CM Helpline 181</b>.
                      </div>
                    ))}
                </div>
              )}

              <div className="gt-privacy-card">
                <h3>30-Day Repeat Check &amp; 10-Day CM Helpline 181 Escalation</h3>
                <p>
                  Complaints closed within 30 days are flagged if repeated. If
                  any complaint receives no response within <b>10 days</b>, an
                  automatic alert goes to Officer Gmail and the ticket escalates
                  directly to <b>CM Helpline 181</b>.
                </p>
              </div>
            </aside>
          </div>
        </main>
      </div>

      <PhoneLoginModal />
    </div>
  );
}
