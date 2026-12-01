"use client";

import React, { useEffect, useRef, useState } from "react";
import Link from "next/link";
import {
  ComplaintSubmitResult,
  useAuth,
} from "@/context/AuthContext";
import { CIVIC_PROBLEMS, COMPLAINT_RECEIVER_EMAIL } from "@/data/civicProblems";
import { SiteHeader } from "@/components/SiteHeader";
import { PhoneLoginModal } from "@/components/PhoneLoginModal";
import { ComplaintModal } from "@/components/ComplaintModal";
import { WalkthroughVideoPlayer } from "@/components/WalkthroughVideoPlayer";
import { CityGraphPanel } from "@/components/CityGraphPanel";
import "./paper-closure.css";

interface SceneItem {
  label: string;
  title: string;
  copy: string;
  renderBody: () => React.ReactNode;
}

const SCENES: SceneItem[] = [
  {
    label: "01 · Complaint received",
    title: "A resident reports a pothole.",
    copy: "One simple complaint is logged from MP Nagar (Ward 45, Bhopal).",
    renderBody: () => (
      <div className="pc-complaint-card">
        <div className="pc-card-top">
          <span className="pc-pill pc-pill-blue">NEW COMPLAINT</span>
          <b>Ticket #BPL-412</b>
        </div>
        <h3 style={{ margin: "12px 0 4px", fontSize: "19px", fontWeight: 700 }}>
          Sadak pe Gaddha — MP Nagar Zone II
        </h3>
        <div className="pc-details">
          <span>📍 Bhopal · Ward 45</span>
          <span>🗓 Today</span>
          <span>Category: Sadak pe Gaddha</span>
        </div>
        <div className="pc-fake-photo" />
      </div>
    ),
  },
  {
    label: "02 · Officer closes the case",
    title: "The officer marks it resolved.",
    copy: "The closing remark says the road was repaired.",
    renderBody: () => (
      <div className="pc-complaint-card">
        <div className="pc-card-top">
          <span className="pc-pill">✓ RESOLVED</span>
          <b>Ticket #BPL-412</b>
        </div>
        <h3 style={{ margin: "12px 0 4px", fontSize: "19px", fontWeight: 700 }}>
          Sadak pe Gaddha — MP Nagar Zone II
        </h3>
        <div className="pc-details">
          <span>📍 Bhopal · Ward 45</span>
          <span>Officer status: Closed</span>
        </div>
        <div className="pc-remark">
          <b>Closing remark</b>
          <br />
          “Road repaired.”
        </div>
        <button type="button" className="pc-btn pc-resolve-btn">
          ✓ Marked resolved
        </button>
      </div>
    ),
  },
  {
    label: "03 · The same problem returns",
    title: "18 days later, another complaint.",
    copy: "Same city. Same ward. Same issue. The road problem is reported again.",
    renderBody: () => (
      <div className="pc-complaint-card">
        <div className="pc-card-top">
          <span className="pc-pill pc-pill-red">REPEAT REPORT</span>
          <b>Ticket #BPL-519</b>
        </div>
        <h3 style={{ margin: "12px 0 4px", fontSize: "19px", fontWeight: 700 }}>
          Road pothole reported again
        </h3>
        <div className="pc-details">
          <span>📍 Bhopal · Ward 45</span>
          <span>🗓 Day 18</span>
        </div>
        <div className="pc-fake-photo" />
      </div>
    ),
  },
  {
    label: "04 · Automatic comparison",
    title: "The system connects both complaints.",
    copy: "It checks the city, ward, issue and time between reports.",
    renderBody: () => (
      <>
        <div className="pc-matching">
          <div className="pc-match-card">
            <span className="pc-pill">CLOSED</span>
            <h4>Ticket #BPL-412</h4>
            <p>“Road repaired” · Bhopal Ward 45</p>
          </div>
          <div className="pc-connector">↔</div>
          <div className="pc-match-card">
            <span className="pc-pill pc-pill-red">REPORTED AGAIN</span>
            <h4>Ticket #BPL-519</h4>
            <p>Sadak pe Gaddha · Bhopal Ward 45</p>
          </div>
        </div>
        <div className="pc-checklist">
          <span className="pc-check">✓ Same city &amp; ward</span>
          <span className="pc-check">✓ Same issue</span>
          <span className="pc-check">✓ 18 days · within 30</span>
        </div>
      </>
    ),
  },
  {
    label: "05 · Resolution-quality signal",
    title: "Closed on paper, not on ground.",
    copy: "A repeat complaint within 30 days flags the previous resolution for review.",
    renderBody: () => (
      <div className="pc-alertbox">
        <span className="pc-pill pc-pill-red">⚠ RESOLUTION QUALITY FLAG</span>
        <h3>
          Closed on paper,
          <br />
          not on ground.
        </h3>
        <p>Repeat complaint detected · Bhopal Ward 45 · Day 18</p>
      </div>
    ),
  },
];

const SLIDE_META = [
  { id: 0, tag: "SLIDE 1", title: "Website Working Video", theme: "royal" },
  { id: 1, tag: "SLIDE 2", title: "5-Step Story Mode", theme: "warm" },
  { id: 2, tag: "SLIDE 3", title: "City-Wise Graph Panel", theme: "slate" },
  { id: 3, tag: "SLIDE 4", title: "Civic Problems & Local Dash", theme: "emerald" },
];

export default function HomePage() {
  const {
    profile,
    isOfficer,
    complaints,
    officerUpdates,
    syncWarning,
    openLoginModal,
    setIsComplaintModalOpen,
    markComplaintResolved,
  } = useAuth();

  const [activeSlide, setActiveSlide] = useState(0);
  const [current, setCurrent] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);
  const [toastText, setToastText] = useState<string | null>(null);
  const [lastReceipt, setLastReceipt] = useState<ComplaintSubmitResult | null>(
    null
  );
  const [openComplaintAfterLogin, setOpenComplaintAfterLogin] = useState(false);

  const slideDeckRef = useRef<HTMLElement | null>(null);
  const intervalRef = useRef<number | null>(null);
  const runTimeoutRef = useRef<number | null>(null);
  const toastTimeoutRef = useRef<number | null>(null);

  const triggerToast = (msg: string) => {
    if (toastTimeoutRef.current !== null) {
      window.clearTimeout(toastTimeoutRef.current);
    }
    setToastText(msg);
    toastTimeoutRef.current = window.setTimeout(() => {
      setToastText(null);
    }, 3600);
  };

  const clearAutoPlay = () => {
    if (intervalRef.current !== null) {
      window.clearInterval(intervalRef.current);
      intervalRef.current = null;
    }
    setIsPlaying(false);
  };

  useEffect(() => {
    return () => {
      if (intervalRef.current !== null) window.clearInterval(intervalRef.current);
      if (runTimeoutRef.current !== null) window.clearTimeout(runTimeoutRef.current);
      if (toastTimeoutRef.current !== null) window.clearTimeout(toastTimeoutRef.current);
    };
  }, []);

  const handleNext = () => {
    setCurrent((prev) => (prev === SCENES.length - 1 ? 0 : prev + 1));
  };

  const handlePrev = () => {
    setCurrent((prev) => (prev > 0 ? prev - 1 : prev));
  };

  const handleToggleAuto = () => {
    if (isPlaying) {
      clearAutoPlay();
      return;
    }
    setIsPlaying(true);
    intervalRef.current = window.setInterval(() => {
      setCurrent((prev) => {
        if (prev >= SCENES.length - 1) {
          clearAutoPlay();
          return prev;
        }
        return prev + 1;
      });
    }, 2200);
  };

  const handleRunDetection = () => {
    clearAutoPlay();
    if (runTimeoutRef.current !== null) window.clearTimeout(runTimeoutRef.current);

    setActiveSlide(1);
    setCurrent(3);
    slideDeckRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });

    runTimeoutRef.current = window.setTimeout(() => {
      setCurrent(4);
      triggerToast("Repeat complaint detected within 30 days.");
    }, 1200);
  };

  const handleOpenFileComplaint = () => {
    if (!profile || !profile.phoneNumber) {
      setOpenComplaintAfterLogin(true);
      openLoginModal("citizen");
      return;
    }
    setIsComplaintModalOpen(true);
  };

  const handleOfficerResolve = async (id: string, category: string) => {
    try {
      await markComplaintResolved(id, `${category} repaired`);
      triggerToast(
        "Complaint marked as resolved. File the same issue again to trigger 30-day detection."
      );
    } catch (err) {
      triggerToast(
        err instanceof Error ? err.message : "Could not update complaint status."
      );
    }
  };

  const activeScene = SCENES[current];
  const resolvedCount =
    155 + complaints.filter((c) => c.status === "Resolved").length;
  const repeatCount =
    23 + complaints.filter((c) => c.isPaperClosureFlag).length;
  const flagCount = 10 + complaints.filter((c) => c.isPaperClosureFlag).length;

  return (
    <div className="pc-root">
      <div className="pc-wrap">
        <SiteHeader onActionToast={triggerToast} />

        <main id="main-content">
        <h1 className="pc-sr-only">
          Paper-Closure Detector — GroundTruth Civic Resolution Quality Intelligence
        </h1>
        {/* 4-PAGE DISTINCT SLIDE DECK */}
        <section ref={slideDeckRef} className="pc-slide-deck" aria-label="4 Interactive Website Slides">
          <div className="pc-slide-nav-bar">
            <div className="pc-slide-tabs" role="tablist" aria-label="Dashboard presentation slides">
              {SLIDE_META.map((s) => (
                <button
                  key={s.id}
                  type="button"
                  role="tab"
                  aria-selected={activeSlide === s.id}
                  onClick={() => setActiveSlide(s.id)}
                  className={`pc-slide-tab theme-${s.theme} ${
                    activeSlide === s.id ? "active" : ""
                  }`}
                >
                  <small>{s.tag}</small>
                  <strong>{s.title}</strong>
                </button>
              ))}
            </div>
            <div className="pc-slide-arrows">
              <button
                type="button"
                className="pc-btn pc-ghost pc-btn-sm"
                onClick={() =>
                  setActiveSlide((prev) =>
                    prev === 0 ? SLIDE_META.length - 1 : prev - 1
                  )
                }
              >
                ← Prev
              </button>
              <button
                type="button"
                className="pc-btn pc-primary pc-btn-sm"
                onClick={() =>
                  setActiveSlide((prev) => (prev + 1) % SLIDE_META.length)
                }
              >
                Next Slide →
              </button>
            </div>
          </div>

          {/* SLIDE 1: Royal Blue Civic Video Hero */}
          {activeSlide === 0 && (
            <div className="pc-slide-panel pc-slide-royal">
              <WalkthroughVideoPlayer
                onStartComplaint={handleOpenFileComplaint}
              />
            </div>
          )}

          {/* SLIDE 2: Warm Editorial Split Story Mode */}
          {activeSlide === 1 && (
            <div className="pc-slide-panel pc-slide-warm">
              <section className="pc-story" aria-label="Story demonstration">
                <div className="pc-story-head">
                  <div>
                    <span className="pc-pill pc-pill-blue">SLIDE 2 · STORY MODE</span>
                    <h2 style={{ marginTop: "8px" }}>
                      How a closed complaint gets checked
                    </h2>
                    <p>Follow the complaint — from report to repeat detection.</p>
                  </div>
                  <div className="pc-tag pc-tag-hide">INTERACTIVE STORY</div>
                </div>

                <div className="pc-scene">
                  <div key={current} className="pc-scene-inner">
                    <div className="pc-scene-label">{activeScene.label}</div>
                    <h2 className="pc-scene-title">{activeScene.title}</h2>
                    <p className="pc-scene-copy">{activeScene.copy}</p>
                    {activeScene.renderBody()}
                  </div>
                </div>

                <div className="pc-progress">
                  <div
                    className="pc-progress-bar"
                    style={{
                      width: `${((current + 1) / SCENES.length) * 100}%`,
                    }}
                  />
                </div>

                <div className="pc-story-foot">
                  <div>
                    <div className="pc-stepper">
                      {SCENES.map((scene, idx) => (
                        <button
                          key={scene.label}
                          type="button"
                          aria-label={`Go to step ${idx + 1}`}
                          onClick={() => {
                            clearAutoPlay();
                            setCurrent(idx);
                          }}
                          className={`pc-stepdot ${
                            idx === current ? "active" : ""
                          }`}
                        />
                      ))}
                    </div>
                    <div className="pc-steptext">
                      Step {current + 1} of {SCENES.length}
                    </div>
                  </div>

                  <div className="pc-controls">
                    <button
                      type="button"
                      className="pc-btn pc-ghost"
                      disabled={current === 0}
                      style={{ opacity: current === 0 ? 0.45 : 1 }}
                      onClick={handlePrev}
                    >
                      ← Back
                    </button>
                    <button
                      type="button"
                      className="pc-btn pc-primary"
                      onClick={handleNext}
                    >
                      {current === SCENES.length - 1
                        ? "Restart story ↺"
                        : "Next step →"}
                    </button>
                    <button
                      type="button"
                      className="pc-btn pc-ghost"
                      onClick={handleToggleAuto}
                    >
                      {isPlaying ? "❚❚ Pause" : "▶ Play story"}
                    </button>
                  </div>
                </div>
              </section>
            </div>
          )}

          {/* SLIDE 3: Dark Slate Analytical City-Wise Graph Panel */}
          {activeSlide === 2 && (
            <div className="pc-slide-panel pc-slide-slate">
              <div className="pc-slide-slate-head">
                <div>
                  <span className="pc-pill pc-pill-blue">
                    SLIDE 3 · LIVE CITY-WISE ANALYTICS
                  </span>
                  <h2>Bhopal · Indore · Ujjain · Mandideep Graph Dashboard</h2>
                  <p>
                    Real-time visual breakdown of complaints, officer closures,
                    and paper-closure repeat signals across Madhya Pradesh.
                  </p>
                </div>
                <Link
                  href="/cities"
                  className="pc-btn pc-primary pc-btn-sm"
                  style={{ textDecoration: "none" }}
                >
                  Open Full City Tracker →
                </Link>
              </div>
              <CityGraphPanel complaints={complaints} darkSurface />
            </div>
          )}

          {/* SLIDE 4: Emerald Civic Problem Deck + Officer Local Updates */}
          {activeSlide === 3 && (
            <div className="pc-slide-panel pc-slide-emerald">
              <div className="pc-slide-emerald-head">
                <div>
                  <span className="pc-pill">
                    SLIDE 4 · REPORT MULTIPLE CIVIC PROBLEMS
                  </span>
                  <h2>Bijli · Naali ka Pani · Sadak pe Gaddha · Naali Chowk</h2>
                  <p>
                    Click any problem card to file a verified complaint — every
                    report is sent directly to <b>{COMPLAINT_RECEIVER_EMAIL}</b>{" "}
                    and monitored for 30 days.
                  </p>
                </div>
                <button
                  type="button"
                  className="pc-btn pc-primary pc-btn-sm"
                  onClick={handleOpenFileComplaint}
                >
                  + File Any Complaint
                </button>
              </div>

              <div className="pc-problems-grid">
                {CIVIC_PROBLEMS.map((prob) => (
                  <button
                    key={prob.id}
                    type="button"
                    onClick={handleOpenFileComplaint}
                    className="pc-problem-card"
                  >
                    <div className="pc-problem-icon">{prob.icon}</div>
                    <h4>{prob.label}</h4>
                    <small>{prob.hindiLabel}</small>
                    <div className="pc-problem-foot">
                      <span>{prob.sampleCount}+ tracked</span>
                      <b>Report →</b>
                    </div>
                  </button>
                ))}
              </div>
            </div>
          )}
        </section>

        {/* Complaint Email Confirmation Receipt */}
        {lastReceipt && (
          <div className="pc-receipt-banner" role="status">
            <div>
              <strong>
                Complaint #{lastReceipt.ticketCode} submitted{" "}
                {lastReceipt.emailDispatched
                  ? `& emailed to ${COMPLAINT_RECEIVER_EMAIL}`
                  : `— ready to notify ${COMPLAINT_RECEIVER_EMAIL}`}
              </strong>
              <span>
                {lastReceipt.flagged
                  ? ` ⚠ Paper-Closure Flag triggered (repeat of #${lastReceipt.repeatOf}).`
                  : " Saved to your citizen report history."}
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

        {/* Local Dashboard Updates Pushed by Officer (Visible to all Citizens) */}
        <section className="pc-local-dash">
          <div className="pc-dashhead">
            <div>
              <span className="pc-pill">LIVE LOCAL DASHBOARD · PUSHED BY OFFICER</span>
              <h2 style={{ marginTop: "6px" }}>
                Official Field Updates &amp; Ward Notices
              </h2>
              <p>
                Real-time repair announcements pushed by the Municipal Officer
                for citizens across Bhopal, Indore, Ujjain, and Mandideep.
              </p>
            </div>
            {isOfficer && (
              <Link
                href="/officer"
                className="pc-btn pc-primary pc-btn-sm"
                style={{ textDecoration: "none" }}
              >
                🛡️ Push New Update
              </Link>
            )}
          </div>

          <div className="pc-updates-grid">
            {officerUpdates.length === 0 ? (
              <>
                <article className="pc-update-card">
                  <div className="pc-card-top">
                    <span className="pc-pill pc-pill-blue">Bhopal · Ward 45</span>
                    <span className="pc-normal">Crew Dispatched</span>
                  </div>
                  <h4>MP Nagar Zone II — Sadak pe Gaddha Patching</h4>
                  <p>
                    Hot-mix bitumen inspection scheduled after Day 18 repeat
                    quality alert. Residents can verify before/after proof in
                    the archive.
                  </p>
                </article>
                <article className="pc-update-card">
                  <div className="pc-card-top">
                    <span className="pc-pill pc-pill-blue">Indore · Ward 58</span>
                    <span className="pc-normal">In Progress</span>
                  </div>
                  <h4>Rajwada Chowk — Naali Chowk &amp; Water Leak Clearing</h4>
                  <p>
                    Drainage jetting crew clearing choked lines and replacing
                    corroded flange valves before evening market hours.
                  </p>
                </article>
                <article className="pc-update-card">
                  <div className="pc-card-top">
                    <span className="pc-pill pc-pill-blue">Ujjain &amp; Mandideep</span>
                    <span className="pc-normal">Verified Resolved</span>
                  </div>
                  <h4>Bijli &amp; Streetlight LED Feeder Restoration</h4>
                  <p>
                    Evening feeder voltage audit completed across Freeganj and
                    Mandideep Bus Stand poles with zero repeat outages.
                  </p>
                </article>
              </>
            ) : (
              officerUpdates.slice(0, 6).map((u) => (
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

        {/* Citizen Login & Complaint Callout */}
        <section className="pc-auth-cta">
          <div>
            <h3>
              {profile
                ? `Logged in as ${isOfficer ? "Authorized Officer" : profile.name} (${
                    profile.email || profile.phoneNumber
                  })`
                : "Dual Login: Citizen (User) & Authorized Officer"}
            </h3>
            <p>
              {profile
                ? `Every complaint you submit is saved to your report log and forwarded to ${COMPLAINT_RECEIVER_EMAIL}.`
                : "Citizens login with Gmail or Mobile OTP to report Bijli, Naali, or Sadak issues. Only the authorized Officer mobile number unlocks the Officer Dashboard."}
            </p>
          </div>
          <div className="pc-dash-actions">
            {!profile && (
              <button
                type="button"
                className="pc-btn pc-ghost"
                onClick={() => openLoginModal("officer")}
              >
                🛡️ Officer Login
              </button>
            )}
            <button
              type="button"
              className="pc-btn pc-primary"
              onClick={handleOpenFileComplaint}
            >
              + File a Complaint
            </button>
          </div>
        </section>

        {syncWarning && (
          <div className="pc-setup-warn" role="status">
            {syncWarning}
          </div>
        )}

        {/* City-Wise Dashboard & Graph Summary */}
        <section className="pc-dashboard">
          <div className="pc-dashhead">
            <div>
              <h2>Madhya Pradesh City-Wise Dashboard &amp; Graphs</h2>
              <p>
                Live resolution quality across Bhopal, Indore, Ujjain &amp;
                Mandideep.
              </p>
            </div>
            <div className="pc-dash-actions">
              <Link href="/archive" className="pc-btn pc-ghost">
                Solved Photos &amp; Videos →
              </Link>
              <button
                type="button"
                className="pc-btn pc-primary"
                onClick={handleRunDetection}
              >
                Run 30-day detection
              </button>
            </div>
          </div>

          <div className="pc-stats">
            <div className="pc-stat">
              <small>Total complaints</small>
              <strong>{203 + complaints.length}</strong>
              <span>Bhopal · Indore · Ujjain · Mandideep</span>
            </div>
            <div className="pc-stat">
              <small>Marked resolved</small>
              <strong>{resolvedCount}</strong>
              <span>Officer closure records</span>
            </div>
            <div className="pc-stat">
              <small>Repeat complaints</small>
              <strong>{repeatCount}</strong>
              <span>Within 30-day window</span>
            </div>
            <div className="pc-stat">
              <small>Quality flags</small>
              <strong>{flagCount}</strong>
              <span>Closed on paper signals</span>
            </div>
          </div>

          <div style={{ marginTop: "18px" }}>
            <CityGraphPanel complaints={complaints} />
          </div>

          {/* Logged-in Citizen's Own Reports */}
          {profile && complaints.length > 0 && (
            <div className="pc-tablebox">
              <div className="pc-tablehead">
                {isOfficer
                  ? `All Live Citizen Complaints (${complaints.length})`
                  : `My Submitted Reports (${complaints.length})`}
              </div>
              <div className="pc-rowdata header">
                <div>Ticket / City / Problem</div>
                <div>Saved Citizen Details</div>
                <div>Status / Remark</div>
                <div>Quality signal</div>
              </div>
              {complaints.map((c) => (
                <div key={c.id} className="pc-rowdata">
                  <div>
                    <b>
                      #{c.ticketCode} · {c.city}
                    </b>
                    <br />
                    {c.ward} · {c.category}
                  </div>
                  <div>
                    <b>{c.reporterName}</b>
                    <br />
                    {c.reporterEmail ? `${c.reporterEmail} · ` : ""}
                    {c.reporterPhone}
                  </div>
                  <div>
                    {c.status === "Resolved" ? (
                      <>“{c.closingRemark}”</>
                    ) : (
                      <div className="pc-row-actions">
                        <span>Open</span>
                        {isOfficer && (
                          <button
                            type="button"
                            className="pc-mini-btn"
                            onClick={() => handleOfficerResolve(c.id, c.category)}
                          >
                            Mark resolved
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
              ))}
            </div>
          )}
        </section>
        </main>
      </div>

      <PhoneLoginModal
        onSuccess={(message) => {
          triggerToast(message);
          if (openComplaintAfterLogin) {
            setOpenComplaintAfterLogin(false);
            setIsComplaintModalOpen(true);
          }
        }}
      />

      <ComplaintModal
        onSubmitted={(result) => {
          setLastReceipt(result);
          if (result.flagged) {
            setActiveSlide(1);
            setCurrent(4);
            triggerToast(
              `Saved #${result.ticketCode} & sent to ${COMPLAINT_RECEIVER_EMAIL} — Paper-closure flag triggered!`
            );
          } else {
            triggerToast(
              `Complaint #${result.ticketCode} sent to ${COMPLAINT_RECEIVER_EMAIL} & saved securely!`
            );
          }
        }}
      />

      {toastText && (
        <div className="pc-toast" role="status">
          {toastText}
        </div>
      )}
    </div>
  );
}
