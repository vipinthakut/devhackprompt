"use client";

import React, { useMemo, useState } from "react";
import type { CitizenComplaint, MpCity } from "@/context/AuthContext";
import { CITY_BASELINES, CIVIC_PROBLEMS } from "@/data/civicProblems";

export function CityGraphPanel({
  complaints = [],
  darkSurface = false,
  onSelectCity,
}: {
  complaints?: CitizenComplaint[];
  darkSurface?: boolean;
  onSelectCity?: (city: MpCity) => void;
}) {
  const [hoveredCity, setHoveredCity] = useState<MpCity | null>(null);

  const cityMetrics = useMemo(() => {
    return CITY_BASELINES.map((base) => {
      const extra = complaints.filter((c) => c.city === base.city);
      const extraResolved = extra.filter((c) => c.status === "Resolved").length;
      const extraFlags = extra.filter((c) => c.isPaperClosureFlag).length;
      return {
        ...base,
        total: base.total + extra.length,
        resolved: base.resolved + extraResolved,
        flags: base.flags + extraFlags,
      };
    });
  }, [complaints]);

  const problemMetrics = useMemo(() => {
    return CIVIC_PROBLEMS.map((p) => {
      const liveMatches = complaints.filter(
        (c) =>
          c.category.toLowerCase().includes(p.englishLabel.toLowerCase()) ||
          c.category.toLowerCase().includes(p.label.toLowerCase().slice(0, 10))
      ).length;
      return {
        ...p,
        count: p.sampleCount + liveMatches,
      };
    });
  }, [complaints]);

  const maxTotal = Math.max(...cityMetrics.map((c) => c.total), 10);
  const maxProblem = Math.max(...problemMetrics.map((p) => p.count), 10);

  const activeHover = hoveredCity
    ? cityMetrics.find((c) => c.city === hoveredCity) ?? null
    : null;

  return (
    <div className={`pc-graph-panel ${darkSurface ? "dark" : ""}`}>
      <div className="pc-graph-card">
        <div className="pc-graph-head">
          <div>
            <h4>City-Wise Complaint &amp; Resolution Graph</h4>
            <p>Bhopal · Indore · Ujjain · Mandideep (Total vs Resolved vs Paper-Closure Flags)</p>
          </div>
          {activeHover ? (
            <div className="pc-graph-tooltip">
              <b>{activeHover.city}</b> · Total: {activeHover.total} · Resolved:{" "}
              {activeHover.resolved} · Flags: {activeHover.flags}
            </div>
          ) : (
            <div className="pc-graph-legend">
              <span>
                <i style={{ background: "#2457d6" }} /> Total
              </span>
              <span>
                <i style={{ background: "#15966a" }} /> Resolved
              </span>
              <span>
                <i style={{ background: "#d93646" }} /> Flagged
              </span>
            </div>
          )}
        </div>

        <svg
          viewBox="0 0 560 215"
          className="pc-bar-svg"
          role="img"
          aria-label="City-wise complaints, resolutions, and paper-closure flags chart"
        >
          {[0, 0.25, 0.5, 0.75, 1].map((t) => {
            const val = Math.round(maxTotal * t);
            const y = 175 - t * 145;
            return (
              <g key={t}>
                <line
                  x1="36"
                  x2="544"
                  y1={y}
                  y2={y}
                  stroke={darkSurface ? "rgba(255,255,255,0.1)" : "#e6ecf5"}
                  strokeWidth="1"
                />
                <text
                  x="28"
                  y={y + 4}
                  textAnchor="end"
                  fill={darkSurface ? "#9cb0d4" : "#68758a"}
                  fontSize="10"
                >
                  {val}
                </text>
              </g>
            );
          })}

          {cityMetrics.map((m, idx) => {
            const groupX = 56 + idx * 124;
            const totalH = (m.total / maxTotal) * 145;
            const resolvedH = (m.resolved / maxTotal) * 145;
            const flagH = Math.max((m.flags / maxTotal) * 145, 8);
            const isActive = hoveredCity === m.city;

            return (
              <g
                key={m.city}
                role="button"
                tabIndex={0}
                aria-label={`${m.city}: ${m.total} total complaints, ${m.resolved} resolved, ${m.flags} paper-closure flags`}
                style={{ cursor: "pointer" }}
                onMouseEnter={() => setHoveredCity(m.city)}
                onMouseLeave={() => setHoveredCity(null)}
                onFocus={() => setHoveredCity(m.city)}
                onBlur={() => setHoveredCity(null)}
                onClick={() => onSelectCity?.(m.city)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    onSelectCity?.(m.city);
                  }
                }}
              >
                <rect
                  x={groupX}
                  y={175 - totalH}
                  width="24"
                  height={totalH}
                  rx="6"
                  fill="#2457d6"
                  opacity={isActive || !hoveredCity ? 1 : 0.65}
                />
                <rect
                  x={groupX + 28}
                  y={175 - resolvedH}
                  width="24"
                  height={resolvedH}
                  rx="6"
                  fill="#15966a"
                  opacity={isActive || !hoveredCity ? 1 : 0.65}
                />
                <rect
                  x={groupX + 56}
                  y={175 - flagH}
                  width="24"
                  height={flagH}
                  rx="6"
                  fill="#d93646"
                  opacity={isActive || !hoveredCity ? 1 : 0.65}
                />

                <text
                  x={groupX + 12}
                  y={170 - totalH}
                  textAnchor="middle"
                  fill={darkSurface ? "#e2ebff" : "#17243b"}
                  fontSize="10"
                  fontWeight="700"
                >
                  {m.total}
                </text>
                <text
                  x={groupX + 40}
                  y={170 - resolvedH}
                  textAnchor="middle"
                  fill="#15966a"
                  fontSize="10"
                  fontWeight="700"
                >
                  {m.resolved}
                </text>
                <text
                  x={groupX + 68}
                  y={170 - flagH}
                  textAnchor="middle"
                  fill="#f87171"
                  fontSize="10"
                  fontWeight="700"
                >
                  {m.flags}
                </text>

                <text
                  x={groupX + 40}
                  y="196"
                  textAnchor="middle"
                  fill={darkSurface ? "#ffffff" : "#17243b"}
                  fontSize="12"
                  fontWeight="800"
                >
                  {m.city}
                </text>
              </g>
            );
          })}
        </svg>
      </div>

      <div className="pc-graph-card">
        <div className="pc-graph-head">
          <div>
            <h4>Problem Breakdown (Bijli · Naali · Sadak · Safai)</h4>
            <p>Live distribution of reported civic issues across tracked wards</p>
          </div>
        </div>

        <div className="pc-problem-bars">
          {problemMetrics.map((item) => {
            const widthPct = Math.max(10, Math.round((item.count / maxProblem) * 100));
            return (
              <div key={item.id} className="pc-pbar-row">
                <div className="pc-pbar-top">
                  <span>
                    {item.icon} <b>{item.label}</b>{" "}
                    <small>({item.hindiLabel})</small>
                  </span>
                  <strong>{item.count} cases</strong>
                </div>
                <div className="pc-pbar-track">
                  <div
                    className="pc-pbar-fill"
                    style={{ width: `${widthPct}%`, backgroundColor: item.color }}
                  />
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
