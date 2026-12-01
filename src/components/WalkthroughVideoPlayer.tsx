"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";

interface VideoChapter {
  id: number;
  startSec: number;
  endSec: number;
  tag: string;
  heading: string;
  caption: string;
  badge: string;
  badgeTone: "blue" | "green" | "red";
  image: string;
  overlayStat: string;
}

const TOTAL_SECONDS = 25;

const CHAPTERS: VideoChapter[] = [
  {
    id: 0,
    startSec: 0,
    endSec: 5,
    tag: "01 · GMAIL & MOBILE LOGIN",
    heading: "Citizen logs in with Gmail & Mobile Number",
    caption:
      "Secure account verification links your Gmail and mobile number so every civic complaint stays authentic and protected.",
    badge: "GMAIL + MOBILE VERIFIED",
    badgeTone: "blue",
    image: "/media/bhopal-mpnagar-before.jpg",
    overlayStat: "Bhopal · Indore · Ujjain · Mandideep",
  },
  {
    id: 1,
    startSec: 5,
    endSec: 10,
    tag: "02 · ISSUE REPORTED",
    heading: "Pothole logged in MP Nagar, Bhopal (#BPL-412)",
    caption:
      "The resident logs the road pothole with city, ward location, and photo evidence into the encrypted audit ledger.",
    badge: "NEW TICKET · BHOPAL",
    badgeTone: "blue",
    image: "/media/indore-vijaynagar-before.jpg",
    overlayStat: "Day 0 · Logged & Verified",
  },
  {
    id: 2,
    startSec: 10,
    endSec: 15,
    tag: "03 · PAPER CLOSURE",
    heading: "Officer marks ticket resolved: “Road repaired”",
    caption:
      "The case is closed in official records — starting the automated 30-day ground-truth monitoring window across MP wards.",
    badge: "CLOSED IN RECORDS",
    badgeTone: "green",
    image: "/media/ujjain-freeganj-before.jpg",
    overlayStat: "30-day watch timer active",
  },
  {
    id: 3,
    startSec: 15,
    endSec: 20,
    tag: "04 · REPEAT DETECTED",
    heading: "Day 18 repeat report triggers Paper-Closure Flag!",
    caption:
      "Same city. Same ward. Within 30 days. The detector links #BPL-412 ↔ #BPL-519 and flags “Closed on paper, not on ground.”",
    badge: "⚠ CLOSED ON PAPER",
    badgeTone: "red",
    image: "/media/mandideep-sectora-before.jpg",
    overlayStat: "Day 18 · Flagged for audit",
  },
  {
    id: 4,
    startSec: 20,
    endSec: 25,
    tag: "05 · VERIFIED GROUND FIX",
    heading: "Re-opened, repaved & archived with proof",
    caption:
      "Real asphalt repair is completed in 4 days, verified by local citizens, and saved permanently in the 24-case Solved Archive.",
    badge: "✓ SOLVED IN 4 DAYS · 2026",
    badgeTone: "green",
    image: "/media/bhopal-mpnagar-after.jpg",
    overlayStat: "Archived with photo & video proof",
  },
];

function formatTime(sec: number): string {
  const whole = Math.floor(sec);
  const mins = Math.floor(whole / 60);
  const rem = whole % 60;
  return `${mins}:${rem.toString().padStart(2, "0")}`;
}

export function WalkthroughVideoPlayer({
  onStartComplaint,
}: {
  onStartComplaint?: () => void;
}) {
  const [elapsed, setElapsed] = useState(0);
  const [playing, setPlaying] = useState(true);
  const [speed, setSpeed] = useState<1 | 1.5 | 2>(1);
  const [showCaptions, setShowCaptions] = useState(true);

  useEffect(() => {
    if (!playing) return;
    const tickMs = 100;
    const timer = window.setInterval(() => {
      setElapsed((prev) => {
        const next = prev + (tickMs / 1000) * speed;
        if (next >= TOTAL_SECONDS) {
          return 0;
        }
        return next;
      });
    }, tickMs);
    return () => window.clearInterval(timer);
  }, [playing, speed]);

  const activeChapter =
    CHAPTERS.find((c) => elapsed >= c.startSec && elapsed < c.endSec) ??
    CHAPTERS[CHAPTERS.length - 1];

  const progressPct = Math.min(100, (elapsed / TOTAL_SECONDS) * 100);

  return (
    <section className="pc-video-showcase" aria-label="Website working video demo">
      <div className="pc-video-top">
        <div>
          <span className="pc-pill pc-pill-blue">LIVE WEBSITE WALKTHROUGH VIDEO</span>
          <h2>See how Paper-Closure Detector works in 25 seconds</h2>
          <p>
            Watch the full lifecycle — from Mobile OTP login and complaint logging
            to 30-day paper-closure detection and verified ground repair.
          </p>
        </div>
        <div className="pc-video-top-actions">
          <Link href="/archive" className="pc-btn pc-ghost pc-btn-sm">
            Past Videos &amp; Photos →
          </Link>
          {onStartComplaint && (
            <button
              type="button"
              className="pc-btn pc-primary pc-btn-sm"
              onClick={onStartComplaint}
            >
              Try It Live
            </button>
          )}
        </div>
      </div>

      <div className="pc-player-frame">
        <div className="pc-player-stage">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            key={activeChapter.image + activeChapter.id}
            src={activeChapter.image}
            alt={activeChapter.heading}
            className={`pc-player-bg ${playing ? "pc-ken-burns" : ""}`}
          />
          <div className="pc-player-scrim" />

          <div className="pc-player-hud-top">
            <span className="pc-rec-pill">
              <span className={`pc-rec-dot ${playing ? "live" : ""}`} />
              {playing ? "PLAYING DEMO" : "PAUSED"} · {activeChapter.tag}
            </span>
            <span className={`pc-video-badge pc-vbadge-${activeChapter.badgeTone}`}>
              {activeChapter.badge}
            </span>
          </div>

          <div className="pc-player-center" key={activeChapter.id}>
            <div className="pc-player-card">
              <div className="pc-player-stat">{activeChapter.overlayStat}</div>
              <h3>{activeChapter.heading}</h3>
              {showCaptions && <p>{activeChapter.caption}</p>}
            </div>
          </div>

          <button
            type="button"
            className="pc-stage-click-overlay"
            aria-label={playing ? "Pause walkthrough video" : "Play walkthrough video"}
            onClick={() => setPlaying((p) => !p)}
          />
        </div>

        <div className="pc-player-controls">
          <div className="pc-scrubber-wrap">
            <input
              type="range"
              min={0}
              max={TOTAL_SECONDS}
              step={0.1}
              value={elapsed}
              aria-label="Video timeline scrubber"
              onChange={(e) => setElapsed(Number(e.target.value))}
              className="pc-scrubber"
              style={{
                background: `linear-gradient(90deg, #2457d6 ${progressPct}%, #2b3b57 ${progressPct}%)`,
              }}
            />
          </div>

          <div className="pc-control-bar">
            <div className="pc-control-left">
              <button
                type="button"
                className="pc-ctrl-btn primary"
                onClick={() => setPlaying((p) => !p)}
              >
                {playing ? "❚❚ Pause" : "▶ Play"}
              </button>
              <button
                type="button"
                className="pc-ctrl-btn"
                onClick={() => {
                  setElapsed(0);
                  setPlaying(true);
                }}
              >
                ↺ Replay
              </button>
              <span className="pc-timecode">
                {formatTime(elapsed)} / {formatTime(TOTAL_SECONDS)}
              </span>
            </div>

            <div className="pc-control-right">
              <button
                type="button"
                className={`pc-ctrl-btn ${showCaptions ? "active" : ""}`}
                onClick={() => setShowCaptions((c) => !c)}
              >
                CC
              </button>
              <button
                type="button"
                className="pc-ctrl-btn"
                onClick={() =>
                  setSpeed((s) => (s === 1 ? 1.5 : s === 1.5 ? 2 : 1))
                }
              >
                {speed}x
              </button>
            </div>
          </div>

          <div className="pc-chapters">
            {CHAPTERS.map((ch) => {
              const isCurrent = activeChapter.id === ch.id;
              return (
                <button
                  key={ch.id}
                  type="button"
                  onClick={() => {
                    setElapsed(ch.startSec + 0.05);
                    setPlaying(true);
                  }}
                  className={`pc-chapter-pill ${isCurrent ? "active" : ""}`}
                >
                  <span>0{ch.id + 1}</span> {ch.tag.replace(/^0\d · /, "")}
                </button>
              );
            })}
          </div>
        </div>
      </div>
    </section>
  );
}
