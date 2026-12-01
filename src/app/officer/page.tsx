"use client";

import React, { useState } from "react";
import Link from "next/link";
import { MpCity, useAuth } from "@/context/AuthContext";
import { ARCHIVE_CASES } from "@/data/archiveMedia";
import {
  CITY_AREAS_MAP,
  CIVIC_PROBLEMS,
  MP_CITIES,
} from "@/data/civicProblems";
import { SiteHeader } from "@/components/SiteHeader";
import { PhoneLoginModal } from "@/components/PhoneLoginModal";
import { CityGraphPanel } from "@/components/CityGraphPanel";
import "../paper-closure.css";

const PRESET_MEDIA = [
  { label: "Bhopal MP Nagar Repaired", value: "/media/bhopal-mpnagar-after.jpg" },
  { label: "Bhopal MP Nagar Pothole", value: "/media/bhopal-mpnagar-before.jpg" },
  { label: "Indore Vijay Nagar Fixed", value: "/media/indore-vijaynagar-after.jpg" },
  { label: "Ujjain Freeganj Repaved", value: "/media/ujjain-freeganj-after.jpg" },
  { label: "Mandideep Sector A Fixed", value: "/media/mandideep-sectora-after.jpg" },
  { label: "LED Streetlight Restored", value: "/media/ward07-streetlight-fixed.jpg" },
  { label: "Water Pipeline Sealed", value: "/media/ward04-waterleak-fixed.jpg" },
];

async function compressImageFile(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error("Could not read image file."));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error("Invalid image file."));
      img.onload = () => {
        const maxW = 720;
        const scale = img.width > maxW ? maxW / img.width : 1;
        const canvas = document.createElement("canvas");
        canvas.width = Math.round(img.width * scale);
        canvas.height = Math.round(img.height * scale);
        const ctx = canvas.getContext("2d");
        if (!ctx) {
          reject(new Error("Canvas unavailable."));
          return;
        }
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        resolve(canvas.toDataURL("image/jpeg", 0.72));
      };
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  });
}

export default function OfficerDashboardPage() {
  const {
    loadingAuth,
    isOfficer,
    profile,
    complaints,
    officerUpdates,
    customArchiveCases,
    hiddenBuiltInArchiveIds,
    openLoginModal,
    markComplaintResolved,
    deleteComplaint,
    publishOfficerUpdate,
    deleteOfficerUpdate,
    addArchiveMedia,
    removeArchiveMedia,
    restoreBuiltInArchive,
  } = useAuth();

  const [toast, setToast] = useState<string | null>(null);
  const [closingRemarks, setClosingRemarks] = useState<Record<string, string>>({});
  const [busyEscalation, setBusyEscalation] = useState(false);
  const [escalationSummary, setEscalationSummary] = useState<string | null>(null);
  const [officerApiKey, setOfficerApiKey] = useState("");

  // Local Dash Broadcast Form
  const [updTitle, setUpdTitle] = useState("");
  const [updCity, setUpdCity] = useState<MpCity | "All MP">("Bhopal");
  const [updWard, setUpdWard] = useState(CITY_AREAS_MAP.Bhopal[0]);
  const [updCategory, setUpdCategory] = useState(CIVIC_PROBLEMS[0].label);
  const [updStatus, setUpdStatus] = useState("Repair Crew Dispatched");
  const [updMessage, setUpdMessage] = useState("");
  const [busyUpdate, setBusyUpdate] = useState(false);

  // Add Media Form
  const [mediaTitle, setMediaTitle] = useState("");
  const [mediaTicket, setMediaTicket] = useState("BPL-901");
  const [mediaCity, setMediaCity] = useState<MpCity>("Bhopal");
  const [mediaWard, setMediaWard] = useState(CITY_AREAS_MAP.Bhopal[0]);
  const [mediaCategory, setMediaCategory] = useState(CIVIC_PROBLEMS[0].label);
  const [mediaType, setMediaType] = useState<"photo" | "video">("photo");
  const [mediaYear, setMediaYear] = useState(2026);
  const [mediaDuration, setMediaDuration] = useState("Solved in 3 days");
  const [mediaAfterUrl, setMediaAfterUrl] = useState(PRESET_MEDIA[0].value);
  const [mediaBeforeUrl, setMediaBeforeUrl] = useState(PRESET_MEDIA[1].value);
  const [mediaSummary, setMediaSummary] = useState("");
  const [busyMedia, setBusyMedia] = useState(false);

  const showToast = (msg: string) => {
    setToast(msg);
    window.setTimeout(() => setToast(null), 3400);
  };

  const handleUploadFile = async (
    e: React.ChangeEvent<HTMLInputElement>,
    target: "after" | "before"
  ) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const dataUrl = await compressImageFile(file);
      if (target === "after") setMediaAfterUrl(dataUrl);
      else setMediaBeforeUrl(dataUrl);
      showToast(`Image "${file.name}" prepared for upload.`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Could not process image.");
    }
  };

  const handlePublishUpdate = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusyUpdate(true);
    try {
      await publishOfficerUpdate({
        title: updTitle,
        message: updMessage,
        city: updCity,
        ward: updWard,
        category: updCategory,
        statusLabel: updStatus,
      });
      setUpdTitle("");
      setUpdMessage("");
      showToast("Local dashboard update pushed live to all citizens!");
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Could not push update.");
    } finally {
      setBusyUpdate(false);
    }
  };

  const handleAddMedia = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusyMedia(true);
    try {
      const todayLabel = new Date().toLocaleDateString("en-US", {
        month: "short",
        day: "2-digit",
        year: "numeric",
      });
      await addArchiveMedia({
        ticketCode: mediaTicket,
        title: mediaTitle,
        city: mediaCity,
        ward: mediaWard,
        category: mediaCategory,
        mediaType,
        year: mediaYear,
        solvedDate: todayLabel,
        solvedDuration: mediaDuration,
        beforeImage: mediaBeforeUrl,
        afterImage: mediaAfterUrl,
        summary: mediaSummary,
      });
      setMediaTitle("");
      setMediaSummary("");
      showToast("Added new proof media to the public Solved Archive!");
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Could not add media.");
    } finally {
      setBusyMedia(false);
    }
  };

  // STRICT FAIL-CLOSED ACCESS GATE: Never render officer dashboard HTML while auth is loading or unverified
  if (loadingAuth || !isOfficer) {
    return (
      <div className="pc-root">
        <div className="pc-wrap">
          <SiteHeader onActionToast={showToast} />
          <main id="main-content">
          <section className="pc-officer-denied">
            <span className="pc-pill pc-pill-red">🔒 RESTRICTED OFFICER DASHBOARD</span>
            <h1>
              {loadingAuth
                ? "Verifying Authorized Officer Session..."
                : "Authorized Officer Verification Required"}
            </h1>
            <p>
              This control dashboard is accessible strictly to the registered
              Municipal Officer verified by SMS OTP on their authorized mobile
              number. Regular citizen accounts and other mobile numbers cannot
              access this panel.
            </p>
            <div className="pc-dash-actions" style={{ justifyContent: "center" }}>
              <button
                type="button"
                className="pc-btn pc-primary"
                disabled={loadingAuth}
                onClick={() => openLoginModal("officer")}
              >
                {loadingAuth
                  ? "Checking Verification..."
                  : "🛡️ Login as Authorized Officer (OTP)"}
              </button>
              <Link href="/" className="pc-btn pc-ghost" style={{ textDecoration: "none" }}>
                ← Return to Home
              </Link>
            </div>
          </section>
          </main>
        </div>
        <PhoneLoginModal onSuccess={showToast} />
      </div>
    );
  }

  return (
    <div className="pc-root">
      <div className="pc-wrap">
        <SiteHeader onActionToast={showToast} />

        <main id="main-content">
        <section className="pc-officer-hero">
          <div>
            <span className="pc-pill pc-pill-red">
              🛡️ VERIFIED OFFICER CONTROL CONSOLE
            </span>
            <h1>Municipal Officer Command Dashboard</h1>
            <p>
              Verified Mobile: <b>{profile?.phoneNumber}</b> · Resolve citizen
              complaints, push live local ward updates to citizens, and manage
              Solved Archive photos &amp; videos.
            </p>
          </div>
          <div className="pc-archive-mini-stats">
            <div>
              <strong>{complaints.length}</strong>
              <span>Citizen Tickets</span>
            </div>
            <div>
              <strong>{officerUpdates.length}</strong>
              <span>Local Broadcasts</span>
            </div>
            <div>
              <strong>
                {customArchiveCases.length +
                  ARCHIVE_CASES.length -
                  hiddenBuiltInArchiveIds.length}
              </strong>
              <span>Archive Media</span>
            </div>
          </div>
        </section>

        {/* City-Wise Graph Panel inside Officer Dashboard */}
        <section style={{ marginTop: "22px" }}>
          <CityGraphPanel complaints={complaints} />
        </section>

        {/* 10-Day No-Response SLA Escalation Control (Officer Gmail + CM Helpline 181) */}
        <section className="pc-local-dash" style={{ marginTop: "22px" }}>
          <div className="pc-dashhead">
            <div>
              <span className="pc-pill pc-pill-red">
                10-DAY NO-RESPONSE SLA · OFFICER GMAIL &amp; CM HELPLINE 181
              </span>
              <h2 style={{ marginTop: "6px" }}>
                Auto-Escalation Monitor (Officer Gmail + CM Helpline 181)
              </h2>
              <p>
                Any unresolved complaint past 10 days automatically alerts
                Officer Gmail (<b>v22354563@gmail.com</b>) and routes the
                citizen directly to <b>CM Helpline 181</b>.
              </p>
            </div>
            <div className="pc-dash-actions">
              <input
                type="password"
                autoComplete="off"
                aria-label="Officer API key for authenticated SLA sweep"
                placeholder="Officer API key"
                value={officerApiKey}
                onChange={(e) => setOfficerApiKey(e.target.value)}
                style={{
                  padding: "8px 10px",
                  borderRadius: "10px",
                  border: "1px solid #d5deeb",
                  fontSize: "13px",
                  minWidth: "160px",
                }}
              />
              <button
                type="button"
                className="pc-btn pc-primary pc-btn-sm"
                disabled={busyEscalation}
                onClick={async () => {
                  setBusyEscalation(true);
                  try {
                    const headers: Record<string, string> = {};
                    if (officerApiKey.trim()) {
                      headers.Authorization = `Bearer ${officerApiKey.trim()}`;
                    }
                    const res = await fetch("/api/complaints/escalate", {
                      method: "POST",
                      headers,
                    });
                    const data = (await res.json()) as {
                      escalated_count?: number;
                      alerts_sent?: number;
                      officer_gmail?: string;
                      error?: string;
                    };
                    if (!res.ok) {
                      const errMsg =
                        data.error ||
                        "Officer API key verification required to run the escalation sweep.";
                      setEscalationSummary(errMsg);
                      showToast(errMsg);
                      return;
                    }
                    const msg = `Checked 10-day SLA: ${data.escalated_count ?? 0} overdue complaint(s) escalated to CM Helpline 181 & alerted ${data.officer_gmail ?? "v22354563@gmail.com"}.`;
                    setEscalationSummary(msg);
                    showToast(msg);
                  } catch {
                    showToast("Could not run 10-day escalation sweep right now.");
                  } finally {
                    setBusyEscalation(false);
                  }
                }}
              >
                {busyEscalation
                  ? "Checking 10-Day Overdue Tickets..."
                  : "Run 10-Day Escalation Sweep →"}
              </button>
              <a
                href="tel:181"
                className="pc-btn pc-ghost pc-btn-sm"
                style={{ textDecoration: "none" }}
              >
                CM Helpline 181
              </a>
            </div>
          </div>
          {escalationSummary && (
            <div className="gt-escalation-card" style={{ marginTop: "12px" }}>
              <strong>{escalationSummary}</strong>
            </div>
          )}
        </section>

        {/* Officer Tools: Push Local Update + Add Archive Photo/Video */}
        <section className="pc-portal-grid" style={{ marginTop: "22px" }}>
          {/* Tool 1: Push Local Dashboard Update to Citizens */}
          <div className="pc-portal-card">
            <span className="pc-pill pc-pill-blue">LOCAL DASHBOARD BROADCAST</span>
            <h3>Push Live Ward Update to Citizens</h3>
            <p className="pc-archive-desc">
              Updates published here appear immediately on the Citizen Home Page
              and Citizen Portal.
            </p>

            <form onSubmit={handlePublishUpdate} className="pc-form">
              <label className="pc-field">
                <span>Update Headline</span>
                <input
                  type="text"
                  required
                  maxLength={140}
                  value={updTitle}
                  onChange={(e) => setUpdTitle(e.target.value)}
                  placeholder="e.g. MP Nagar Ward 45 Road Patch Team Dispatched"
                />
              </label>

              <div className="pc-two-col">
                <label className="pc-field">
                  <span>City</span>
                  <select
                    value={updCity}
                    onChange={(e) => {
                      const c = e.target.value as MpCity | "All MP";
                      setUpdCity(c);
                      if (c !== "All MP") setUpdWard(CITY_AREAS_MAP[c][0]);
                      else setUpdWard("All Wards (Bhopal, Indore, Ujjain, Mandideep)");
                    }}
                  >
                    <option value="All MP">All MP Cities</option>
                    {MP_CITIES.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="pc-field">
                  <span>Status Tag</span>
                  <select
                    value={updStatus}
                    onChange={(e) => setUpdStatus(e.target.value)}
                  >
                    <option value="Repair Crew Dispatched">Repair Crew Dispatched</option>
                    <option value="Ground Inspection Complete">Ground Inspection Complete</option>
                    <option value="Verified Resolved">Verified Resolved</option>
                    <option value="Urgent Civic Notice">Urgent Civic Notice</option>
                  </select>
                </label>
              </div>

              <div className="pc-two-col">
                <label className="pc-field">
                  <span>Ward / Locality</span>
                  <input
                    type="text"
                    required
                    maxLength={100}
                    value={updWard}
                    onChange={(e) => setUpdWard(e.target.value)}
                  />
                </label>
                <label className="pc-field">
                  <span>Problem Type</span>
                  <select
                    value={updCategory}
                    onChange={(e) => setUpdCategory(e.target.value)}
                  >
                    {CIVIC_PROBLEMS.map((p) => (
                      <option key={p.id} value={p.label}>
                        {p.label}
                      </option>
                    ))}
                  </select>
                </label>
              </div>

              <label className="pc-field">
                <span>Broadcast Message</span>
                <textarea
                  required
                  rows={3}
                  maxLength={800}
                  value={updMessage}
                  onChange={(e) => setUpdMessage(e.target.value)}
                  placeholder="Share schedule, contractor crew details, or verified ground repair confirmation..."
                />
              </label>

              <button
                type="submit"
                disabled={busyUpdate}
                className="pc-btn pc-primary pc-full"
              >
                {busyUpdate ? "Publishing Update..." : "Push Update to Citizen Dashboard"}
              </button>
            </form>

            {officerUpdates.length > 0 && (
              <div className="pc-officer-list">
                <h4>Published Local Updates ({officerUpdates.length})</h4>
                {officerUpdates.map((u) => (
                  <div key={u.id} className="pc-officer-list-item">
                    <div>
                      <b>
                        [{u.city}] {u.title}
                      </b>
                      <small>{u.ward} · {u.statusLabel}</small>
                    </div>
                    <button
                      type="button"
                      className="pc-danger-mini"
                      onClick={async () => {
                        await deleteOfficerUpdate(u.id);
                        showToast("Update removed.");
                      }}
                    >
                      Remove
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Tool 2: Add Images & Videos to Solved Archive */}
          <div className="pc-portal-card">
            <span className="pc-pill">SOLVED ARCHIVE MEDIA MANAGER</span>
            <h3>Add Image or Proof Video to Website</h3>
            <p className="pc-archive-desc">
              Upload new before/after photos or proof video entries directly to
              the Solved Archive gallery.
            </p>

            <form onSubmit={handleAddMedia} className="pc-form">
              <div className="pc-two-col">
                <label className="pc-field">
                  <span>Title</span>
                  <input
                    type="text"
                    required
                    maxLength={160}
                    value={mediaTitle}
                    onChange={(e) => setMediaTitle(e.target.value)}
                    placeholder="e.g. Kolar Road Naali Chowk Cleared"
                  />
                </label>
                <label className="pc-field">
                  <span>Ticket ID</span>
                  <input
                    type="text"
                    required
                    maxLength={32}
                    value={mediaTicket}
                    onChange={(e) => setMediaTicket(e.target.value)}
                    placeholder="BPL-901"
                  />
                </label>
              </div>

              <div className="pc-two-col">
                <label className="pc-field">
                  <span>City</span>
                  <select
                    value={mediaCity}
                    onChange={(e) => {
                      const c = e.target.value as MpCity;
                      setMediaCity(c);
                      setMediaWard(CITY_AREAS_MAP[c][0]);
                    }}
                  >
                    {MP_CITIES.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="pc-field">
                  <span>Media Type</span>
                  <select
                    value={mediaType}
                    onChange={(e) =>
                      setMediaType(e.target.value as "photo" | "video")
                    }
                  >
                    <option value="photo">🖼 Before/After Photo</option>
                    <option value="video">▶ Proof Video Entry</option>
                  </select>
                </label>
              </div>

              <div className="pc-two-col">
                <label className="pc-field">
                  <span>Ward / Area</span>
                  <input
                    type="text"
                    required
                    maxLength={100}
                    value={mediaWard}
                    onChange={(e) => setMediaWard(e.target.value)}
                  />
                </label>
                <label className="pc-field">
                  <span>Problem Type</span>
                  <select
                    value={mediaCategory}
                    onChange={(e) => setMediaCategory(e.target.value)}
                  >
                    {CIVIC_PROBLEMS.map((p) => (
                      <option key={p.id} value={p.label}>
                        {p.label}
                      </option>
                    ))}
                  </select>
                </label>
              </div>

              <div className="pc-two-col">
                <label className="pc-field">
                  <span>Year</span>
                  <input
                    type="number"
                    min={2018}
                    max={2030}
                    value={mediaYear}
                    onChange={(e) => setMediaYear(Number(e.target.value))}
                  />
                </label>
                <label className="pc-field">
                  <span>Solve Duration</span>
                  <input
                    type="text"
                    required
                    maxLength={60}
                    value={mediaDuration}
                    onChange={(e) => setMediaDuration(e.target.value)}
                    placeholder="Solved in 3 days"
                  />
                </label>
              </div>

              <div className="pc-two-col">
                <label className="pc-field">
                  <span>After Photo / Proof Video (Preset, URL, or File)</span>
                  <select
                    value={
                      PRESET_MEDIA.some((p) => p.value === mediaAfterUrl)
                        ? mediaAfterUrl
                        : ""
                    }
                    onChange={(e) => {
                      if (e.target.value) setMediaAfterUrl(e.target.value);
                    }}
                  >
                    <option value="">Custom uploaded / pasted URL</option>
                    {PRESET_MEDIA.map((p) => (
                      <option key={p.value} value={p.value}>
                        {p.label}
                      </option>
                    ))}
                  </select>
                  <input
                    type="text"
                    value={mediaAfterUrl.startsWith("data:") ? "" : mediaAfterUrl}
                    onChange={(e) => setMediaAfterUrl(e.target.value)}
                    placeholder="Paste https:// image or .mp4 video URL"
                  />
                  <input
                    type="file"
                    accept="image/*"
                    onChange={(e) => handleUploadFile(e, "after")}
                  />
                </label>

                <label className="pc-field">
                  <span>Before Photo (Preset, URL, or Upload)</span>
                  <select
                    value={
                      PRESET_MEDIA.some((p) => p.value === mediaBeforeUrl)
                        ? mediaBeforeUrl
                        : ""
                    }
                    onChange={(e) => {
                      if (e.target.value) setMediaBeforeUrl(e.target.value);
                    }}
                  >
                    <option value="">Custom uploaded / pasted URL</option>
                    {PRESET_MEDIA.map((p) => (
                      <option key={p.value} value={p.value}>
                        {p.label}
                      </option>
                    ))}
                  </select>
                  <input
                    type="text"
                    value={mediaBeforeUrl.startsWith("data:") ? "" : mediaBeforeUrl}
                    onChange={(e) => setMediaBeforeUrl(e.target.value)}
                    placeholder="Paste https:// before image URL"
                  />
                  <input
                    type="file"
                    accept="image/*"
                    onChange={(e) => handleUploadFile(e, "before")}
                  />
                </label>
              </div>

              <label className="pc-field">
                <span>Inspection Summary</span>
                <textarea
                  required
                  rows={2}
                  maxLength={600}
                  value={mediaSummary}
                  onChange={(e) => setMediaSummary(e.target.value)}
                  placeholder="Describe the ground repair proof..."
                />
              </label>

              <button
                type="submit"
                disabled={busyMedia}
                className="pc-btn pc-primary pc-full"
              >
                {busyMedia ? "Publishing Media..." : "+ Add Image / Video to Archive"}
              </button>
            </form>
          </div>
        </section>

        {/* All Citizen Complaints Management Table */}
        <section className="pc-dashboard">
          <div className="pc-tablebox">
            <div className="pc-tablehead">
              All Citizen Complaints Queue ({complaints.length})
            </div>
            <div className="pc-rowdata header">
              <div>Ticket / City / Problem</div>
              <div>Citizen Contact</div>
              <div>Officer Resolution Action</div>
              <div>Signal / Remove</div>
            </div>
            {complaints.length === 0 ? (
              <div className="pc-empty-row">
                No citizen complaints logged in the live database yet.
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
                      <div className="pc-resolve-inline">
                        <input
                          type="text"
                          placeholder="Closing remark..."
                          value={closingRemarks[c.id] ?? ""}
                          onChange={(e) =>
                            setClosingRemarks((prev) => ({
                              ...prev,
                              [c.id]: e.target.value,
                            }))
                          }
                        />
                        <button
                          type="button"
                          className="pc-mini-btn"
                          onClick={async () => {
                            await markComplaintResolved(
                              c.id,
                              closingRemarks[c.id] || `${c.category} resolved on ground`
                            );
                            showToast(`Ticket #${c.ticketCode} marked Resolved.`);
                          }}
                        >
                          Resolve
                        </button>
                      </div>
                    )}
                  </div>
                  <div className="pc-row-actions">
                    {c.isPaperClosureFlag ? (
                      <span className="pc-flag">Paper-Closure Flag</span>
                    ) : (
                      <span className="pc-normal">Standard</span>
                    )}
                    <button
                      type="button"
                      className="pc-danger-mini"
                      onClick={async () => {
                        await deleteComplaint(c.id);
                        showToast(`Removed #${c.ticketCode}.`);
                      }}
                    >
                      Delete
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
        </section>

        {/* Remove / Restore Existing Archive Media */}
        <section className="pc-dashboard">
          <div className="pc-tablebox">
            <div className="pc-tablehead">
              Remove or Restore Solved Archive Photos &amp; Videos
            </div>
            {customArchiveCases.map((item) => (
              <div key={item.id} className="pc-rowdata">
                <div>
                  <b>
                    [Officer Added] #{item.ticketCode} · {item.title}
                  </b>
                  <br />
                  {item.city} · {item.ward}
                </div>
                <div>{item.mediaType === "video" ? "▶ Video" : "🖼 Photo"}</div>
                <div>
                  {item.solvedDuration} ({item.year})
                </div>
                <div>
                  <button
                    type="button"
                    className="pc-danger-mini"
                    onClick={async () => {
                      await removeArchiveMedia(item.id, false);
                      showToast(`Removed "${item.title}" from archive.`);
                    }}
                  >
                    Remove Media
                  </button>
                </div>
              </div>
            ))}
            {ARCHIVE_CASES.map((item) => {
              const isHidden = hiddenBuiltInArchiveIds.includes(item.id);
              return (
                <div
                  key={item.id}
                  className="pc-rowdata"
                  style={{ opacity: isHidden ? 0.55 : 1 }}
                >
                  <div>
                    <b>
                      #{item.ticketCode} · {item.title}
                    </b>
                    <br />
                    {item.city} · {item.ward}
                  </div>
                  <div>{item.mediaType === "video" ? "▶ Video" : "🖼 Photo"}</div>
                  <div>
                    {item.solvedDuration} ({item.year})
                  </div>
                  <div>
                    {isHidden ? (
                      <button
                        type="button"
                        className="pc-mini-btn"
                        onClick={async () => {
                          await restoreBuiltInArchive(item.id);
                          showToast(`Restored "${item.title}" to archive.`);
                        }}
                      >
                        Restore
                      </button>
                    ) : (
                      <button
                        type="button"
                        className="pc-danger-mini"
                        onClick={async () => {
                          await removeArchiveMedia(item.id, true);
                          showToast(`Removed "${item.title}" from archive.`);
                        }}
                      >
                        Remove Media
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </section>
        </main>
      </div>

      {toast && (
        <div className="pc-toast" role="status">
          {toast}
        </div>
      )}
    </div>
  );
}
