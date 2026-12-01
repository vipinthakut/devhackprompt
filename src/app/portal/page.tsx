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
import { SiteHeader } from "@/components/SiteHeader";
import { PhoneLoginModal } from "@/components/PhoneLoginModal";
import "../paper-closure.css";

export default function CitizenPortalPage() {
  const {
    profile,
    isOfficer,
    complaints,
    officerUpdates,
    syncWarning,
    signInWithGmail,
    saveCitizenDetails,
    openLoginModal,
    submitComplaint,
    markComplaintResolved,
    logout,
  } = useAuth();

  const [nameInput, setNameInput] = useState("");
  const [phoneInput, setPhoneInput] = useState("");
  const [city, setCity] = useState<MpCity>("Bhopal");
  const [ward, setWard] = useState(CITY_AREAS_MAP.Bhopal[0]);
  const [category, setCategory] = useState(CIVIC_PROBLEMS[0].label);
  const [description, setDescription] = useState("");
  const [busyProfile, setBusyProfile] = useState(false);
  const [busyComplaint, setBusyComplaint] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [lastReceipt, setLastReceipt] = useState<ComplaintSubmitResult | null>(
    null
  );

  useEffect(() => {
    if (profile) {
      setNameInput(profile.name);
      setPhoneInput(profile.phoneNumber || "+91");
    }
  }, [profile]);

  const showToast = (msg: string) => {
    setToast(msg);
    window.setTimeout(() => setToast(null), 3600);
  };

  const handleCitySelect = (nextCity: MpCity) => {
    setCity(nextCity);
    setWard(CITY_AREAS_MAP[nextCity][0]);
  };

  const handleGmailDirect = async () => {
    setFormError(null);
    setBusyProfile(true);
    try {
      const signed = await signInWithGmail();
      showToast(`Signed in with Gmail (${signed.email})!`);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : "Gmail login failed.");
    } finally {
      setBusyProfile(false);
    }
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    setBusyProfile(true);
    try {
      const saved = await saveCitizenDetails(nameInput, phoneInput);
      showToast(`Profile saved for ${saved.name} (${saved.phoneNumber}).`);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : "Could not save profile.");
    } finally {
      setBusyProfile(false);
    }
  };

  const handleSubmitComplaint = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    if (!profile) {
      openLoginModal("citizen");
      return;
    }
    setBusyComplaint(true);
    try {
      const res = await submitComplaint({ city, ward, category, description });
      setDescription("");
      setLastReceipt(res);
      if (res.flagged) {
        showToast(
          `Saved #${res.ticketCode} & sent to ${COMPLAINT_RECEIVER_EMAIL} — Paper-closure flag triggered (repeat of #${res.repeatOf})!`
        );
      } else {
        showToast(
          `Complaint #${res.ticketCode} saved & forwarded to ${COMPLAINT_RECEIVER_EMAIL}!`
        );
      }
    } catch (err) {
      setFormError(
        err instanceof Error ? err.message : "Failed to save complaint."
      );
    } finally {
      setBusyComplaint(false);
    }
  };

  return (
    <div className="pc-root">
      <div className="pc-wrap">
        <SiteHeader onActionToast={showToast} />

        <main id="main-content">
        <section className="pc-archive-hero">
          <div>
            <span className="pc-pill">CITIZEN PORTAL · OWN REPORTS &amp; LOCAL DASH</span>
            <h1>User Login · File Complaints &amp; View Officer Updates</h1>
            <p>
              Report Bijli, Naali ka Pani, Sadak pe Gaddha, Naali Chowk, or
              Safai issues in Bhopal, Indore, Ujjain, and Mandideep. Every
              complaint is saved to your report log and sent to{" "}
              <b>{COMPLAINT_RECEIVER_EMAIL}</b>.
            </p>
          </div>
          {profile && (
            <button
              type="button"
              className="pc-btn pc-ghost pc-btn-sm"
              onClick={async () => {
                await logout();
                showToast("Signed out securely.");
              }}
            >
              Sign Out
            </button>
          )}
        </section>

        {formError && (
          <div className="pc-error-banner" role="alert">
            {formError}
          </div>
        )}

        {syncWarning && (
          <div className="pc-setup-warn" role="status">
            {syncWarning}
          </div>
        )}

        {lastReceipt && (
          <div className="pc-receipt-banner" role="status">
            <div>
              <strong>
                Complaint #{lastReceipt.ticketCode} logged{" "}
                {lastReceipt.emailDispatched
                  ? `& forwarded to ${COMPLAINT_RECEIVER_EMAIL}`
                  : `— ready to email ${COMPLAINT_RECEIVER_EMAIL}`}
              </strong>
              <span>
                {lastReceipt.flagged
                  ? ` ⚠ Paper-Closure Flag triggered (repeat of #${lastReceipt.repeatOf}).`
                  : " Visible below under My Submitted Complaints."}
              </span>
            </div>
            <div className="pc-dash-actions">
              <a
                href={lastReceipt.mailtoHref}
                className="pc-mini-btn"
                style={{ textDecoration: "none" }}
              >
                Open Email Copy →
              </a>
              <button
                type="button"
                className="pc-link-btn"
                onClick={() => setLastReceipt(null)}
              >
                Dismiss
              </button>
            </div>
          </div>
        )}

        <section className="pc-portal-grid">
          {/* Column 1: Citizen Profile */}
          <div className="pc-portal-card">
            <span className="pc-pill pc-pill-blue">STEP 1 · USER ACCOUNT</span>
            <h3>Your Verified Citizen Profile</h3>

            {!profile ? (
              <div className="pc-form">
                <p className="pc-archive-desc">
                  Log in with your personal Gmail account or verify via Mobile
                  SMS OTP to file complaints and see your own report status.
                </p>
                <button
                  type="button"
                  disabled={busyProfile}
                  onClick={handleGmailDirect}
                  className="pc-btn pc-google-btn pc-full"
                >
                  {busyProfile
                    ? "Opening Google Sign-In..."
                    : "Continue with Gmail Account"}
                </button>
                <button
                  type="button"
                  onClick={() => openLoginModal("citizen")}
                  className="pc-btn pc-ghost pc-full"
                >
                  Or Login with Mobile SMS OTP
                </button>
              </div>
            ) : (
              <form onSubmit={handleSaveProfile} className="pc-form">
                <div className="pc-reporter-strip">
                  <div>
                    <small>Account Role</small>
                    <strong>
                      {isOfficer
                        ? "Authorized Officer"
                        : profile.authProvider === "google"
                          ? "Citizen (Gmail)"
                          : "Citizen (Mobile OTP)"}
                    </strong>
                  </div>
                  <div>
                    <small>Verified Email</small>
                    <strong>{profile.email || "Phone Account"}</strong>
                  </div>
                </div>

                <label className="pc-field">
                  <span>Full Name</span>
                  <input
                    type="text"
                    required
                    maxLength={120}
                    value={nameInput}
                    onChange={(e) => setNameInput(e.target.value)}
                    placeholder="Your full name"
                  />
                </label>

                <label className="pc-field">
                  <span>Mobile Number (Saved with every complaint)</span>
                  <input
                    type="tel"
                    required
                    maxLength={20}
                    value={phoneInput}
                    onChange={(e) => setPhoneInput(e.target.value)}
                    placeholder="+91 9876543210"
                  />
                </label>

                <button
                  type="submit"
                  disabled={busyProfile}
                  className="pc-btn pc-primary pc-full"
                >
                  {busyProfile ? "Saving Profile..." : "Save Citizen Profile"}
                </button>
              </form>
            )}
          </div>

          {/* Column 2: File a New Complaint */}
          <div className="pc-portal-card">
            <span className="pc-pill">STEP 2 · REPORT CIVIC PROBLEM</span>
            <h3>File a New Complaint</h3>

            <form onSubmit={handleSubmitComplaint} className="pc-form">
              <div className="pc-two-col">
                <label className="pc-field">
                  <span>City</span>
                  <select
                    value={city}
                    onChange={(e) => handleCitySelect(e.target.value as MpCity)}
                  >
                    {MP_CITIES.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="pc-field">
                  <span>Problem Category</span>
                  <select
                    value={category}
                    onChange={(e) => setCategory(e.target.value)}
                  >
                    {CIVIC_PROBLEMS.map((prob) => (
                      <option key={prob.id} value={prob.label}>
                        {prob.icon} {prob.label}
                      </option>
                    ))}
                  </select>
                </label>
              </div>

              <label className="pc-field">
                <span>Locality / Ward</span>
                <select value={ward} onChange={(e) => setWard(e.target.value)}>
                  {CITY_AREAS_MAP[city].map((area) => (
                    <option key={area} value={area}>
                      {area}
                    </option>
                  ))}
                </select>
              </label>

              <label className="pc-field">
                <span>Complaint Description</span>
                <textarea
                  required
                  rows={3}
                  maxLength={1000}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder={`Describe the exact landmark and ${category.toLowerCase()} in ${city}...`}
                />
                <small>
                  Forwarded automatically to {COMPLAINT_RECEIVER_EMAIL}
                </small>
              </label>

              <button
                type="submit"
                disabled={busyComplaint}
                className="pc-btn pc-primary pc-full"
              >
                {busyComplaint
                  ? "Submitting & Sending Email..."
                  : profile
                    ? `Submit ${city} Complaint`
                    : "Login first to Submit Complaint"}
              </button>
            </form>
          </div>
        </section>

        {/* Citizen's Own Submitted Complaints */}
        <section className="pc-dashboard">
          <div className="pc-tablebox">
            <div className="pc-tablehead">
              {isOfficer
                ? `All Citizen Complaints (${complaints.length})`
                : `My Submitted Reports (${complaints.length})`}
            </div>
            <div className="pc-rowdata header">
              <div>Ticket / City / Problem</div>
              <div>Saved Citizen Details</div>
              <div>Status / Officer Remark</div>
              <div>30-Day Quality Signal</div>
            </div>
            {complaints.length === 0 ? (
              <div className="pc-empty-row">
                {profile
                  ? "You have not filed any complaints yet. Submit a report above to track your ticket and notify v22354563@gmail.com."
                  : "Sign in with Gmail or Mobile OTP above to view your own reports and file a new complaint."}
              </div>
            ) : (
              complaints.map((c) => (
                <div key={c.id} className="pc-rowdata">
                  <div>
                    <b>
                      #{c.ticketCode} · {c.city}
                    </b>
                    <br />
                    {c.ward} · {c.category}
                    <br />
                    <small style={{ color: "#68758a" }}>{c.description}</small>
                  </div>
                  <div>
                    <b>{c.reporterName}</b>
                    <br />
                    {c.reporterEmail && (
                      <>
                        <span>{c.reporterEmail}</span>
                        <br />
                      </>
                    )}
                    <span>{c.reporterPhone}</span>
                  </div>
                  <div>
                    {c.status === "Resolved" ? (
                      <span className="pc-normal">✓ “{c.closingRemark}”</span>
                    ) : (
                      <div className="pc-row-actions">
                        <span>Open · Awaiting Officer</span>
                        {Math.floor(
                          (Date.now() - c.createdAtMs) / (24 * 60 * 60 * 1000)
                        ) >= 10 ? (
                          <>
                            <span className="pc-flag">
                              10+ Days Overdue · CM Helpline 181
                            </span>
                            <a
                              href="tel:181"
                              className="pc-mini-btn"
                              style={{ textDecoration: "none" }}
                            >
                              Call 181
                            </a>
                            <a
                              href={`mailto:${COMPLAINT_RECEIVER_EMAIL}?subject=${encodeURIComponent(
                                `[10-Day No-Response Alert] #${c.ticketCode} (${c.city})`
                              )}&body=${encodeURIComponent(
                                `Complaint #${c.ticketCode} (${c.city} - ${c.ward}, ${c.category}) has had no response for over 10 days and is being escalated to CM Helpline 181.`
                              )}`}
                              className="pc-mini-btn"
                              style={{ textDecoration: "none" }}
                            >
                              Alert Officer Gmail
                            </a>
                          </>
                        ) : (
                          <small style={{ color: "#4a5971" }}>
                            Auto-escalates to Officer Gmail &amp; CM Helpline 181
                            after 10 days
                          </small>
                        )}
                        {isOfficer && (
                          <button
                            type="button"
                            className="pc-mini-btn"
                            onClick={async () => {
                              await markComplaintResolved(
                                c.id,
                                `${c.category} repaired on ground`
                              );
                              showToast(`Marked #${c.ticketCode} as Resolved.`);
                            }}
                          >
                            Resolve
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                  <div>
                    {c.isPaperClosureFlag ? (
                      <span className="pc-flag">
                        Flagged (Repeat of #{c.repeatOfTicket})
                      </span>
                    ) : (
                      <span className="pc-normal">No flag</span>
                    )}
                  </div>
                </div>
              ))
            )}
          </div>
        </section>

        {/* Local Dashboard Updates Pushed by Officer */}
        <section className="pc-local-dash" style={{ marginTop: "22px" }}>
          <div className="pc-dashhead">
            <div>
              <span className="pc-pill">LOCAL DASHBOARD · PUSHED BY OFFICER</span>
              <h2 style={{ marginTop: "6px" }}>
                Latest Officer Ward Updates &amp; Ground Action Notices
              </h2>
              <p>
                Official updates pushed by the Municipal Officer appear here for
                all logged-in citizens.
              </p>
            </div>
          </div>
          <div className="pc-updates-grid">
            {officerUpdates.length === 0 ? (
              <div className="pc-empty-archive">
                No custom Officer notices posted yet — check back soon for live
                field crew dispatches across Bhopal, Indore, Ujjain &amp;
                Mandideep.
              </div>
            ) : (
              officerUpdates.map((u) => (
                <article key={u.id} className="pc-update-card">
                  <div className="pc-card-top">
                    <span className="pc-pill pc-pill-blue">
                      {u.city} · {u.ward}
                    </span>
                    <span className="pc-normal">{u.statusLabel}</span>
                  </div>
                  <h4>{u.title}</h4>
                  <p>{u.message}</p>
                  <small style={{ color: "#68758a" }}>{u.category}</small>
                </article>
              ))
            )}
          </div>
        </section>
        </main>
      </div>

      <PhoneLoginModal onSuccess={showToast} />
      {toast && (
        <div className="pc-toast" role="status">
          {toast}
        </div>
      )}
    </div>
  );
}
