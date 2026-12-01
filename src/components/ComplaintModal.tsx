"use client";

import React, { useEffect, useState } from "react";
import {
  ComplaintSubmitResult,
  MpCity,
  useAuth,
} from "@/context/AuthContext";
import {
  CITY_AREAS_MAP,
  CIVIC_PROBLEMS,
  COMPLAINT_RECEIVER_EMAIL,
  MP_CITIES,
} from "@/data/civicProblems";

export function ComplaintModal({
  onSubmitted,
}: {
  onSubmitted?: (result: ComplaintSubmitResult) => void;
}) {
  const {
    profile,
    isComplaintModalOpen,
    setIsComplaintModalOpen,
    openLoginModal,
    defaultComplaintCity,
    submitComplaint,
  } = useAuth();

  const [city, setCity] = useState<MpCity>(defaultComplaintCity);
  const [ward, setWard] = useState(CITY_AREAS_MAP[defaultComplaintCity][0]);
  const [category, setCategory] = useState(CIVIC_PROBLEMS[0].label);
  const [description, setDescription] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setCity(defaultComplaintCity);
    setWard(CITY_AREAS_MAP[defaultComplaintCity][0]);
  }, [defaultComplaintCity]);

  useEffect(() => {
    if (!isComplaintModalOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setError(null);
        setIsComplaintModalOpen(false);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [isComplaintModalOpen, setIsComplaintModalOpen]);

  if (!isComplaintModalOpen) return null;

  const handleCityChange = (nextCity: MpCity) => {
    setCity(nextCity);
    setWard(CITY_AREAS_MAP[nextCity][0]);
  };

  const handleClose = () => {
    setError(null);
    setIsComplaintModalOpen(false);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!profile || !profile.phoneNumber) {
      setIsComplaintModalOpen(false);
      openLoginModal("citizen");
      return;
    }

    setError(null);
    setBusy(true);
    try {
      const result = await submitComplaint({ city, ward, category, description });
      setDescription("");
      setIsComplaintModalOpen(false);
      onSubmitted?.(result);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Unable to submit complaint right now. Please try again."
      );
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      className="pc-modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="Submit a Ward Complaint"
      onClick={handleClose}
    >
      <div className="pc-modal" onClick={(e) => e.stopPropagation()}>
        <div className="pc-modal-head">
          <div>
            <span className="pc-pill">VERIFIED COMPLAINT RECORD</span>
            <h3>File a Civic Complaint</h3>
            <p>
              Reports are logged securely, checked for 30-day paper-closure
              repeats, and forwarded directly to{" "}
              <b>{COMPLAINT_RECEIVER_EMAIL}</b>.
            </p>
          </div>
          <button
            type="button"
            className="pc-modal-close"
            onClick={handleClose}
            aria-label="Close complaint modal"
          >
            ✕
          </button>
        </div>

        {profile && (
          <div className="pc-reporter-strip">
            <div>
              <small>Verified Citizen</small>
              <strong>{profile.name}</strong>
              <small>{profile.email || "Phone verified"}</small>
            </div>
            <div>
              <small>Mobile Number</small>
              <strong>{profile.phoneNumber || "Add mobile in login"}</strong>
            </div>
          </div>
        )}

        {error && (
          <div className="pc-error-banner" role="alert">
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="pc-form">
          <div className="pc-two-col">
            <label className="pc-field">
              <span>City (MP)</span>
              <select
                value={city}
                onChange={(e) => handleCityChange(e.target.value as MpCity)}
              >
                {MP_CITIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </label>

            <label className="pc-field">
              <span>Problem Type</span>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value)}
              >
                {CIVIC_PROBLEMS.map((p) => (
                  <option key={p.id} value={p.label}>
                    {p.icon} {p.label}
                  </option>
                ))}
              </select>
            </label>
          </div>

          <label className="pc-field">
            <span>Area / Ward</span>
            <select value={ward} onChange={(e) => setWard(e.target.value)}>
              {CITY_AREAS_MAP[city].map((area) => (
                <option key={area} value={area}>
                  {area}
                </option>
              ))}
            </select>
          </label>

          <label className="pc-field">
            <span>Problem Details</span>
            <textarea
              required
              rows={3}
              maxLength={1000}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder={`Describe the exact landmark (e.g. bijli pole out, naali chowk, sadak pe gaddha) in ${city}...`}
            />
          </label>

          <button
            type="submit"
            disabled={busy}
            className="pc-btn pc-primary pc-full"
          >
            {busy ? "Submitting & Sending Email..." : "Submit Complaint"}
          </button>
        </form>
      </div>
    </div>
  );
}
