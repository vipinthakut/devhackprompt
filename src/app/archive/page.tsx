"use client";

import React, { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { ARCHIVE_CASES, ArchiveCase, ArchiveMediaType } from "@/data/archiveMedia";
import { MpCity, useAuth } from "@/context/AuthContext";
import { SiteHeader } from "@/components/SiteHeader";
import { PhoneLoginModal } from "@/components/PhoneLoginModal";
import "../paper-closure.css";

const CITIES: ("All" | MpCity)[] = ["All", "Bhopal", "Indore", "Ujjain", "Mandideep"];
const YEARS: ("All" | 2026 | 2025 | 2024 | 2023 | 2022 | 2021)[] = [
  "All",
  2026,
  2025,
  2024,
  2023,
  2022,
  2021,
];

function BeforeAfterCardMedia({ item }: { item: ArchiveCase }) {
  const [split, setSplit] = useState(50);
  return (
    <div className="pc-compare-box">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={item.afterImage}
        alt={`${item.title} after repair`}
        className="pc-compare-img"
      />
      <div
        className="pc-compare-before-wrap"
        style={{ clipPath: `inset(0 ${100 - split}% 0 0)` }}
      >
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={item.beforeImage}
          alt={`${item.title} before repair`}
          className="pc-compare-img"
        />
      </div>
      <div className="pc-compare-divider" style={{ left: `${split}%` }} />
      <span className="pc-compare-tag left">BEFORE</span>
      <span className="pc-compare-tag right">AFTER FIX</span>
      <input
        type="range"
        min={5}
        max={95}
        value={split}
        aria-label={`Compare before and after for ${item.title}`}
        onChange={(e) => setSplit(Number(e.target.value))}
        className="pc-compare-range"
      />
    </div>
  );
}

function ArchiveVideoModal({
  item,
  onClose,
}: {
  item: ArchiveCase | null;
  onClose: () => void;
}) {
  const [sec, setSec] = useState(0);
  const [playing, setPlaying] = useState(true);
  const total = 15;

  useEffect(() => {
    if (!item) return;
    setSec(0);
    setPlaying(true);
  }, [item]);

  useEffect(() => {
    if (!item || !playing) return;
    const t = window.setInterval(() => {
      setSec((prev) => (prev + 0.1 >= total ? 0 : prev + 0.1));
    }, 100);
    return () => window.clearInterval(t);
  }, [item, playing]);

  useEffect(() => {
    if (!item) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [item, onClose]);

  if (!item) return null;

  const isAfterPhase = sec >= 7;
  const pct = Math.min(100, (sec / total) * 100);
  const isDirectVideoFile =
    /\.(mp4|webm|ogg)(\?.*)?$/i.test(item.afterImage) ||
    item.afterImage.startsWith("data:video/");

  return (
    <div
      className="pc-modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label={`Proof video for ${item.title}`}
      onClick={onClose}
    >
      <div
        className="pc-modal pc-modal-wide"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="pc-modal-head">
          <div>
            <span className="pc-pill pc-pill-blue">
              ARCHIVED PROOF VIDEO · {item.city.toUpperCase()} · {item.year}
            </span>
            <h3>
              #{item.ticketCode} · {item.title}
            </h3>
            <p>
              {item.ward} · {item.solvedDuration} ({item.solvedDate}) · Verified
              by {item.verifiedByCount} residents
            </p>
          </div>
          <button
            type="button"
            className="pc-modal-close"
            onClick={onClose}
            aria-label="Close video player"
          >
            ✕
          </button>
        </div>

        {isDirectVideoFile ? (
          <div className="pc-player-frame" style={{ marginTop: "14px" }}>
            <video
              src={item.afterImage}
              controls
              autoPlay
              playsInline
              style={{ width: "100%", maxHeight: "420px", display: "block", background: "#000" }}
            />
          </div>
        ) : (
        <div className="pc-player-frame" style={{ marginTop: "14px" }}>
          <div className="pc-player-stage pc-player-stage-sm">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={isAfterPhase ? item.afterImage : item.beforeImage}
              alt={item.title}
              className={`pc-player-bg ${playing ? "pc-ken-burns" : ""}`}
            />
            <div className="pc-player-scrim" />
            <div className="pc-player-hud-top">
              <span className="pc-rec-pill">
                <span className={`pc-rec-dot ${playing ? "live" : ""}`} />
                {isAfterPhase ? "AFTER GROUND REPAIR" : "BEFORE / REPEAT REPORT"} ·{" "}
                {item.city} · {item.solvedDate}
              </span>
              <span className="pc-video-badge pc-vbadge-green">
                {item.solvedDuration.toUpperCase()}
              </span>
            </div>
            <div className="pc-player-center">
              <div className="pc-player-card">
                <div className="pc-player-stat">{item.paperClosureNote}</div>
                <h3>
                  {isAfterPhase
                    ? `Verified Fixed · ${item.solvedDate}`
                    : `Reported in ${item.ward} (${item.year})`}
                </h3>
                <p>
                  {isAfterPhase
                    ? `Officer remark: “${item.officerRemark}”`
                    : item.summary}
                </p>
              </div>
            </div>
          </div>

          <div className="pc-player-controls">
            <input
              type="range"
              min={0}
              max={total}
              step={0.1}
              value={sec}
              aria-label="Archive video timeline"
              onChange={(e) => setSec(Number(e.target.value))}
              className="pc-scrubber"
              style={{
                background: `linear-gradient(90deg, #2457d6 ${pct}%, #2b3b57 ${pct}%)`,
              }}
            />
            <div className="pc-control-bar">
              <div className="pc-control-left">
                <button
                  type="button"
                  className="pc-ctrl-btn primary"
                  onClick={() => setPlaying((p) => !p)}
                >
                  {playing ? "❚❚ Pause" : "▶ Play"}
                </button>
                <span className="pc-timecode">
                  0:{Math.floor(sec).toString().padStart(2, "0")} / 0:{total}
                </span>
              </div>
              <span className="pc-timecode">
                Verified by {item.verifiedByCount} citizens
              </span>
            </div>
          </div>
        </div>
        )}
      </div>
    </div>
  );
}

export default function ArchivePage() {
  const {
    isOfficer,
    customArchiveCases,
    hiddenBuiltInArchiveIds,
    removeArchiveMedia,
  } = useAuth();

  const [cityFilter, setCityFilter] = useState<"All" | MpCity>("All");
  const [yearFilter, setYearFilter] = useState<
    "All" | 2026 | 2025 | 2024 | 2023 | 2022 | 2021
  >("All");
  const [mediaFilter, setMediaFilter] = useState<"all" | ArchiveMediaType>("all");
  const [search, setSearch] = useState("");
  const [activeVideo, setActiveVideo] = useState<ArchiveCase | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  const showToast = (msg: string) => {
    setToast(msg);
    window.setTimeout(() => setToast(null), 3200);
  };

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const paramCity = params.get("city");
    if (
      paramCity === "Bhopal" ||
      paramCity === "Indore" ||
      paramCity === "Ujjain" ||
      paramCity === "Mandideep"
    ) {
      setCityFilter(paramCity);
    }
  }, []);

  const builtInIds = useMemo(() => new Set(ARCHIVE_CASES.map((c) => c.id)), []);

  const allActiveCases = useMemo(() => {
    const visibleBuiltIn = ARCHIVE_CASES.filter(
      (c) => !hiddenBuiltInArchiveIds.includes(c.id)
    );
    return [...customArchiveCases, ...visibleBuiltIn];
  }, [customArchiveCases, hiddenBuiltInArchiveIds]);

  const filteredCases = useMemo(() => {
    const q = search.trim().toLowerCase();
    return allActiveCases.filter((item) => {
      if (cityFilter !== "All" && item.city !== cityFilter) return false;
      if (yearFilter !== "All" && item.year !== yearFilter) return false;
      if (mediaFilter !== "all" && item.mediaType !== mediaFilter) return false;
      if (
        q &&
        !item.title.toLowerCase().includes(q) &&
        !item.city.toLowerCase().includes(q) &&
        !item.ward.toLowerCase().includes(q) &&
        !item.category.toLowerCase().includes(q) &&
        !item.ticketCode.toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [allActiveCases, cityFilter, yearFilter, mediaFilter, search]);

  const videoCount = allActiveCases.filter((c) => c.mediaType === "video").length;

  return (
    <div className="pc-root">
      <div className="pc-wrap">
        <SiteHeader onActionToast={showToast} />

        <main id="main-content">
        <section className="pc-archive-hero">
          <div>
            <span className="pc-pill">
              {allActiveCases.length} VERIFIED EVIDENCE RECORDS (2021–2026)
            </span>
            <h1>Solved Videos &amp; Photos — Bhopal, Indore, Ujjain &amp; Mandideep</h1>
            <p>
              Inspect archived civic repair records with exact solve time, year,
              city ward details, paper-closure re-fix history, and before/after
              ground proof.
            </p>
          </div>
          <div className="pc-dash-actions">
            {isOfficer && (
              <Link
                href="/officer"
                className="pc-btn pc-primary pc-btn-sm"
                style={{ textDecoration: "none" }}
              >
                🛡️ + Add / Manage Media
              </Link>
            )}
            <div className="pc-archive-mini-stats">
              <div>
                <strong>{allActiveCases.length}</strong>
                <span>Total Records</span>
              </div>
              <div>
                <strong>{videoCount}</strong>
                <span>Proof Videos</span>
              </div>
            </div>
          </div>
        </section>

        <section className="pc-filter-bar" aria-label="Filter by city, year, and media">
          <div className="pc-filter-group">
            {CITIES.map((c) => (
              <button
                key={c}
                type="button"
                aria-pressed={cityFilter === c}
                onClick={() => setCityFilter(c)}
                className={`pc-filter-pill ${cityFilter === c ? "active" : ""}`}
              >
                {c === "All"
                  ? `All Cities (${allActiveCases.length})`
                  : `${c} (${allActiveCases.filter((x) => x.city === c).length})`}
              </button>
            ))}
          </div>

          <div className="pc-filter-group">
            {YEARS.map((yr) => (
              <button
                key={String(yr)}
                type="button"
                aria-pressed={yearFilter === yr}
                onClick={() => setYearFilter(yr)}
                className={`pc-filter-pill ${yearFilter === yr ? "active" : ""}`}
              >
                {yr === "All" ? "All Years" : yr}
              </button>
            ))}
          </div>

          <div className="pc-filter-group">
            <button
              type="button"
              aria-pressed={mediaFilter === "all"}
              onClick={() => setMediaFilter("all")}
              className={`pc-filter-pill ${mediaFilter === "all" ? "active" : ""}`}
            >
              All Media
            </button>
            <button
              type="button"
              aria-pressed={mediaFilter === "video"}
              onClick={() => setMediaFilter("video")}
              className={`pc-filter-pill ${mediaFilter === "video" ? "active" : ""}`}
            >
              ▶ Videos
            </button>
            <button
              type="button"
              aria-pressed={mediaFilter === "photo"}
              onClick={() => setMediaFilter("photo")}
              className={`pc-filter-pill ${mediaFilter === "photo" ? "active" : ""}`}
            >
              🖼 Before/After Photos
            </button>
          </div>

          <input
            type="search"
            aria-label="Search solved archive records by city, ward, or ticket"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search Bhopal, Indore, Ujjain, Mandideep..."
            className="pc-archive-search"
          />
        </section>

        <section className="pc-archive-grid">
          {filteredCases.length === 0 ? (
            <div className="pc-empty-archive">
              No archived videos or photos match the selected city/year filter.
            </div>
          ) : (
            filteredCases.map((item) => {
              const isBuiltIn = builtInIds.has(item.id);
              return (
                <article key={item.id} className="pc-archive-card">
                  {item.mediaType === "video" ? (
                    <button
                      type="button"
                      className="pc-video-thumb"
                      onClick={() => setActiveVideo(item)}
                    >
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={
                          /\.(mp4|webm|ogg)(\?.*)?$/i.test(item.afterImage) ||
                          item.afterImage.startsWith("data:video/")
                            ? item.beforeImage
                            : item.afterImage
                        }
                        alt={item.title}
                      />
                      <div className="pc-video-thumb-overlay">
                        <span className="pc-play-circle">▶</span>
                      </div>
                      <span className="pc-thumb-badge left">
                        {item.durationLabel || "Video Proof"}
                      </span>
                      <span className="pc-thumb-badge right">
                        {item.city} · {item.year}
                      </span>
                    </button>
                  ) : (
                    <BeforeAfterCardMedia item={item} />
                  )}

                  <div className="pc-archive-body">
                    <div className="pc-archive-meta-row">
                      <span className="pc-pill pc-pill-blue">
                        {item.city} · #{item.ticketCode}
                      </span>
                      <span className="pc-year-chip">{item.year}</span>
                    </div>

                    <h3>{item.title}</h3>
                    <div className="pc-ward-sub">{item.ward}</div>
                    <p className="pc-archive-desc">{item.summary}</p>

                    <div className="pc-solve-strip">
                      <span className="pc-solve-time">⏱ {item.solvedDuration}</span>
                      <span className="pc-solve-date">📅 {item.solvedDate}</span>
                    </div>

                    <div
                      className={`pc-audit-note ${
                        item.wasPaperClosure ? "reopened" : "clean"
                      }`}
                    >
                      {item.paperClosureNote}
                    </div>

                    <div className="pc-archive-foot">
                      <span>✓ Verified by {item.verifiedByCount} residents</span>
                      <div className="pc-row-actions">
                        {item.mediaType === "video" ? (
                          <button
                            type="button"
                            className="pc-link-btn"
                            onClick={() => setActiveVideo(item)}
                          >
                            Watch Video →
                          </button>
                        ) : (
                          <span className="pc-drag-hint">Drag slider</span>
                        )}
                        {isOfficer && (
                          <button
                            type="button"
                            className="pc-danger-mini"
                            onClick={async () => {
                              await removeArchiveMedia(item.id, isBuiltIn);
                              showToast(`Removed "${item.title}" from archive.`);
                            }}
                          >
                            Remove
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                </article>
              );
            })
          )}
        </section>
        </main>
      </div>

      <ArchiveVideoModal
        item={activeVideo}
        onClose={() => setActiveVideo(null)}
      />
      <PhoneLoginModal onSuccess={showToast} />
      {toast && (
        <div className="pc-toast" role="status">
          {toast}
        </div>
      )}
    </div>
  );
}
