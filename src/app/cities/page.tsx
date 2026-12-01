"use client";

import React, { useMemo, useState } from "react";
import Link from "next/link";
import { ARCHIVE_CASES } from "@/data/archiveMedia";
import { COMPLAINT_RECEIVER_EMAIL } from "@/data/civicProblems";
import { MpCity, useAuth } from "@/context/AuthContext";
import { SiteHeader } from "@/components/SiteHeader";
import { PhoneLoginModal } from "@/components/PhoneLoginModal";
import { ComplaintModal } from "@/components/ComplaintModal";
import { CityGraphPanel } from "@/components/CityGraphPanel";
import "../paper-closure.css";

interface CityMeta {
  city: MpCity;
  subtitle: string;
  totalComplaints: number;
  markedResolved: number;
  repeat30d: number;
  flags: number;
  avgSolveDays: string;
  topAreas: {
    area: string;
    issue: string;
    remark: string;
    repeat: string;
    flagged: boolean;
  }[];
}

const CITY_DATA: CityMeta[] = [
  {
    city: "Bhopal",
    subtitle: "Capital Municipal Wards · MP Nagar, Kolar, Arera, BHEL",
    totalComplaints: 64,
    markedResolved: 48,
    repeat30d: 7,
    flags: 3,
    avgSolveDays: "4.1 days",
    topAreas: [
      {
        area: "MP Nagar Zone II (Ward 45)",
        issue: "Sadak pe Gaddha (Road Pothole)",
        remark: "“Road repaired”",
        repeat: "Day 18 · Same issue",
        flagged: true,
      },
      {
        area: "Kolar Road (Ward 80)",
        issue: "Naali Chowk ho Jana (Blocked Drain)",
        remark: "“Drain cleared”",
        repeat: "Day 11 · Same issue",
        flagged: true,
      },
      {
        area: "Arera Colony E-4 (Ward 46)",
        issue: "Bijli / Streetlight Problem",
        remark: "“LED pole restored”",
        repeat: "No repeat detected",
        flagged: false,
      },
    ],
  },
  {
    city: "Indore",
    subtitle: "Clean City Municipal Wards · Vijay Nagar, Rajwada, Palasia",
    totalComplaints: 58,
    markedResolved: 49,
    repeat30d: 5,
    flags: 2,
    avgSolveDays: "3.2 days",
    topAreas: [
      {
        area: "Vijay Nagar Square (Ward 36)",
        issue: "Sadak pe Gaddha (Road Pothole)",
        remark: "“Asphalt patched”",
        repeat: "Day 14 · Same issue",
        flagged: true,
      },
      {
        area: "Rajwada Chowk (Ward 58)",
        issue: "Naali ka Pani / Water Overflow",
        remark: "“Drainage joint sealed”",
        repeat: "Day 7 · Same issue",
        flagged: true,
      },
      {
        area: "Palasia Main Road (Ward 41)",
        issue: "Kachra / Safai Samasya (Garbage)",
        remark: "“Tipper schedule restored”",
        repeat: "No repeat detected",
        flagged: false,
      },
    ],
  },
  {
    city: "Ujjain",
    subtitle: "Heritage & Corridor Wards · Freeganj, Mahakal Lok, Nanakheda",
    totalComplaints: 42,
    markedResolved: 31,
    repeat30d: 5,
    flags: 2,
    avgSolveDays: "4.4 days",
    topAreas: [
      {
        area: "Freeganj Tower Chowk (Ward 34)",
        issue: "Sadak pe Gaddha (Road Pothole)",
        remark: "“Market road tarred”",
        repeat: "Day 15 · Same issue",
        flagged: true,
      },
      {
        area: "Dewas Gate Crossing (Ward 27)",
        issue: "Naali Chowk ho Jana (Blocked Drain)",
        remark: "“Chamber jetting done”",
        repeat: "Day 12 · Same issue",
        flagged: true,
      },
      {
        area: "Nanakheda Bus Stand (Ward 42)",
        issue: "Bijli / Streetlight Problem",
        remark: "“LED fixture fixed”",
        repeat: "No repeat detected",
        flagged: false,
      },
    ],
  },
  {
    city: "Mandideep",
    subtitle: "Industrial Township Wards · Sector A, NH-46, Satlapur",
    totalComplaints: 39,
    markedResolved: 27,
    repeat30d: 6,
    flags: 3,
    avgSolveDays: "4.8 days",
    topAreas: [
      {
        area: "Industrial Area Sector A (Ward 08)",
        issue: "Sadak pe Gaddha (Road Pothole)",
        remark: "“Gravel leveled”",
        repeat: "Day 13 · Same issue",
        flagged: true,
      },
      {
        area: "NH-46 Service Road (Ward 11)",
        issue: "Naali ka Pani / Water Overflow",
        remark: "“Culvert opened”",
        repeat: "Day 10 · Same issue",
        flagged: true,
      },
      {
        area: "Satlapur Colony (Ward 05)",
        issue: "Peene ke Pani ki Pipeline Leakage",
        remark: "“Main valve sealed”",
        repeat: "No repeat detected",
        flagged: false,
      },
    ],
  },
];

export default function CitiesPage() {
  const {
    profile,
    complaints,
    officerUpdates,
    customArchiveCases,
    hiddenBuiltInArchiveIds,
    openLoginModal,
    setIsComplaintModalOpen,
    setDefaultComplaintCity,
  } = useAuth();

  const [selectedCity, setSelectedCity] = useState<MpCity>("Bhopal");
  const [toast, setToast] = useState<string | null>(null);

  const showToast = (msg: string) => {
    setToast(msg);
    window.setTimeout(() => setToast(null), 3400);
  };

  const activeCity = useMemo(
    () => CITY_DATA.find((c) => c.city === selectedCity) ?? CITY_DATA[0],
    [selectedCity]
  );

  const totalVisibleArchive =
    customArchiveCases.length +
    ARCHIVE_CASES.filter((a) => !hiddenBuiltInArchiveIds.includes(a.id)).length;

  const cityArchiveCount = useMemo(() => {
    const builtIn = ARCHIVE_CASES.filter(
      (a) => a.city === selectedCity && !hiddenBuiltInArchiveIds.includes(a.id)
    ).length;
    const custom = customArchiveCases.filter(
      (a) => a.city === selectedCity
    ).length;
    return builtIn + custom;
  }, [selectedCity, customArchiveCases, hiddenBuiltInArchiveIds]);

  const cityUserComplaints = useMemo(
    () => complaints.filter((c) => c.city === selectedCity),
    [complaints, selectedCity]
  );

  const cityOfficerUpdates = useMemo(
    () =>
      officerUpdates.filter(
        (u) => u.city === selectedCity || u.city === "All MP"
      ),
    [officerUpdates, selectedCity]
  );

  const handleReportInCity = () => {
    setDefaultComplaintCity(selectedCity);
    if (!profile || !profile.phoneNumber) {
      openLoginModal("citizen");
      return;
    }
    setIsComplaintModalOpen(true);
  };

  return (
    <div className="pc-root">
      <div className="pc-wrap">
        <SiteHeader onActionToast={showToast} />

        <main id="main-content">
        <section className="pc-archive-hero">
          <div>
            <span className="pc-pill pc-pill-blue">
              MADHYA PRADESH WARD MONITOR &amp; GRAPHS
            </span>
            <h1>Bhopal · Indore · Ujjain · Mandideep City Dashboard</h1>
            <p>
              Compare city-wise graphs, Bijli / Naali / Sadak complaint loads,
              30-day paper-closure quality flags, and live Officer ward notices.
            </p>
          </div>
          <div className="pc-dash-actions">
            <Link href="/archive" className="pc-btn pc-ghost pc-btn-sm">
              Browse {totalVisibleArchive} Solved Proofs →
            </Link>
            <button
              type="button"
              className="pc-btn pc-primary pc-btn-sm"
              onClick={handleReportInCity}
            >
              + Report in {selectedCity}
            </button>
          </div>
        </section>

        {/* Interactive City-Wise Bar Graph + Problem Breakdown */}
        <section style={{ marginTop: "20px" }}>
          <CityGraphPanel
            complaints={complaints}
            onSelectCity={(city) => {
              setSelectedCity(city);
              showToast(`Viewing ${city} ward analytics and officer notices.`);
            }}
          />
        </section>

        <section className="pc-city-tabs" aria-label="Select Madhya Pradesh city">
          {CITY_DATA.map((item) => {
            const active = item.city === selectedCity;
            const liveExtra = complaints.filter((c) => c.city === item.city).length;
            return (
              <button
                key={item.city}
                type="button"
                onClick={() => setSelectedCity(item.city)}
                className={`pc-city-card ${active ? "active" : ""}`}
              >
                <div className="pc-city-card-top">
                  <strong>{item.city}</strong>
                  <span className="pc-flag">{item.flags} flags</span>
                </div>
                <small>{item.subtitle}</small>
                <div className="pc-city-card-meta">
                  <span>{item.totalComplaints + liveExtra} cases</span>
                  <span>Avg {item.avgSolveDays}</span>
                </div>
              </button>
            );
          })}
        </section>

        {/* Officer Local Updates for Selected City */}
        {cityOfficerUpdates.length > 0 && (
          <section className="pc-local-dash" style={{ marginTop: "20px" }}>
            <div className="pc-dashhead">
              <div>
                <span className="pc-pill">
                  OFFICER LOCAL UPDATES · {selectedCity.toUpperCase()}
                </span>
                <h2 style={{ marginTop: "6px" }}>
                  Live Notices Pushed for {selectedCity}
                </h2>
              </div>
            </div>
            <div className="pc-updates-grid">
              {cityOfficerUpdates.map((u) => (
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
              ))}
            </div>
          </section>
        )}

        <section className="pc-dashboard">
          <div className="pc-dashhead">
            <div>
              <h2>{activeCity.city} Resolution Quality Summary</h2>
              <p>{activeCity.subtitle}</p>
            </div>
            <div className="pc-dash-actions">
              <Link
                href={`/archive?city=${activeCity.city}`}
                className="pc-btn pc-ghost pc-btn-sm"
              >
                View {cityArchiveCount} {activeCity.city} Proofs →
              </Link>
              <button
                type="button"
                className="pc-btn pc-primary pc-btn-sm"
                onClick={() =>
                  showToast(
                    `30-day scan complete for ${activeCity.city}: ${activeCity.flags} paper-closure flags verified.`
                  )
                }
              >
                Run {activeCity.city} 30-day scan
              </button>
            </div>
          </div>

          <div className="pc-stats">
            <div className="pc-stat">
              <small>Total complaints</small>
              <strong>
                {activeCity.totalComplaints + cityUserComplaints.length}
              </strong>
              <span>Logged in {activeCity.city}</span>
            </div>
            <div className="pc-stat">
              <small>Marked resolved</small>
              <strong>
                {activeCity.markedResolved +
                  cityUserComplaints.filter((c) => c.status === "Resolved").length}
              </strong>
              <span>Officer closure records</span>
            </div>
            <div className="pc-stat">
              <small>Repeat complaints</small>
              <strong>
                {activeCity.repeat30d +
                  cityUserComplaints.filter((c) => c.isPaperClosureFlag).length}
              </strong>
              <span>Within 30-day window</span>
            </div>
            <div className="pc-stat">
              <small>Quality flags</small>
              <strong>
                {activeCity.flags +
                  cityUserComplaints.filter((c) => c.isPaperClosureFlag).length}
              </strong>
              <span>Closed on paper signals</span>
            </div>
          </div>

          <div className="pc-tablebox">
            <div className="pc-tablehead">
              {activeCity.city} — Active Ward Resolution Checks (Bijli · Naali · Sadak)
            </div>
            <div className="pc-rowdata header">
              <div>Area / Problem</div>
              <div>Closing remark</div>
              <div>Repeat report</div>
              <div>Quality signal</div>
            </div>
            {activeCity.topAreas.map((row) => (
              <div key={row.area} className="pc-rowdata">
                <div>
                  <b>{row.area}</b>
                  <br />
                  {row.issue}
                </div>
                <div>{row.remark}</div>
                <div>{row.repeat}</div>
                <div>
                  <span className={row.flagged ? "pc-flag" : "pc-normal"}>
                    {row.flagged ? "Flagged" : "No flag"}
                  </span>
                </div>
              </div>
            ))}
          </div>
        </section>
        </main>
      </div>

      <PhoneLoginModal onSuccess={showToast} />
      <ComplaintModal
        onSubmitted={(res) =>
          showToast(
            res.flagged
              ? `Saved #${res.ticketCode} & sent to ${COMPLAINT_RECEIVER_EMAIL} — Paper-closure flag triggered!`
              : `Saved #${res.ticketCode} in ${selectedCity} & notified ${COMPLAINT_RECEIVER_EMAIL}!`
          )
        }
      />

      {toast && (
        <div className="pc-toast" role="status">
          {toast}
        </div>
      )}
    </div>
  );
}
