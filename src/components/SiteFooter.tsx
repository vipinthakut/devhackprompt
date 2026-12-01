import React from "react";
import Link from "next/link";

export function SiteFooter() {
  return (
    <footer className="gt-footer" aria-label="Site footer">
      <div className="gt-footer-inner">
        <div className="gt-footer-brand">
          <div className="pc-brand">
            <span className="pc-logo" aria-hidden="true">
              PC
            </span>
            <div>
              <span className="pc-brand-title">GroundTruth</span>
              <small>Paper-Closure Detector · Civic Accountability</small>
            </div>
          </div>
          <p className="gt-footer-copy">
            Detecting civic complaints closed on paper but unresolved on the
            ground using the 30-day repeat verification rule.
          </p>
        </div>

        <nav className="gt-footer-col" aria-label="Product links">
          <h2>Product</h2>
          <ul>
            <li>
              <Link href="/complaint">File a complaint</Link>
            </li>
            <li>
              <Link href="/cities">Check a ward</Link>
            </li>
            <li>
              <Link href="/archive">Solved Archive</Link>
            </li>
            <li>
              <Link href="/portal">Citizen Portal</Link>
            </li>
          </ul>
        </nav>

        <div className="gt-footer-col">
          <h2>Privacy &amp; Trust</h2>
          <p className="gt-footer-note">
            Citizen names and full mobile numbers are never published on public
            dashboards or case explorers.
          </p>
        </div>
      </div>
    </footer>
  );
}
