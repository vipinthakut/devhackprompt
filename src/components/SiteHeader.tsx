"use client";

import React from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useAuth } from "@/context/AuthContext";

const PUBLIC_NAV_PAGES = [
  { href: "/", label: "1. Home" },
  { href: "/archive", label: "2. Solved Archive" },
  { href: "/cities", label: "3. MP Cities & Graphs" },
  { href: "/portal", label: "4. Citizen Portal" },
  { href: "/complaint", label: "File a complaint" },
];

export function SiteHeader({
  onActionToast,
}: {
  onActionToast?: (msg: string) => void;
}) {
  const pathname = usePathname();
  const { profile, isOfficer, openLoginModal, logout } = useAuth();

  const cleanPath =
    pathname && pathname.length > 1 && pathname.endsWith("/")
      ? pathname.slice(0, -1)
      : pathname || "/";

  return (
    <>
      <a href="#main-content" className="pc-skip-link">
        Skip to main content
      </a>
      <header className="pc-top pc-top-sticky">
      <div className="pc-brand">
        <Link href="/" className="pc-logo" style={{ textDecoration: "none" }}>
          PC
        </Link>
        <div>
          <span className="pc-brand-title">Paper-Closure Detector</span>
          <small>GroundTruth · Bhopal · Indore · Ujjain · Mandideep</small>
        </div>
      </div>

      <nav className="pc-main-nav" aria-label="Primary website pages">
        {PUBLIC_NAV_PAGES.map((item) => {
          const active = cleanPath === item.href;
          return (
            <Link
              key={item.href}
              href={item.href}
              aria-current={active ? "page" : undefined}
              className={`pc-console-link ${active ? "active" : ""}`}
            >
              {item.label}
            </Link>
          );
        })}

        {/* Officer Dashboard link is ONLY visible to verified Officer (+91 8085711318) */}
        {isOfficer && (
          <Link
            href="/officer"
            aria-current={cleanPath === "/officer" ? "page" : undefined}
            className={`pc-console-link officer-link ${
              cleanPath === "/officer" ? "active" : ""
            }`}
          >
            🛡️ Officer Dashboard
          </Link>
        )}
      </nav>

      <div className="pc-top-right">
        <Link
          href="/cities"
          className="pc-btn pc-primary pc-btn-sm"
          style={{ textDecoration: "none" }}
        >
          Check a ward
        </Link>

        {profile ? (
          <>
            <Link
              href={isOfficer ? "/officer" : "/portal"}
              className={`pc-user-chip ${isOfficer ? "officer" : ""}`}
              style={{ textDecoration: "none" }}
            >
              <span className="pc-user-dot" />
              <span>{isOfficer ? "Officer" : profile.name}</span>
              <span className="pc-user-phone">
                {profile.phoneNumber || profile.email}
              </span>
            </Link>
            <button
              type="button"
              className="pc-btn pc-ghost pc-btn-sm"
              onClick={async () => {
                await logout();
                onActionToast?.("Signed out securely.");
              }}
            >
              Logout
            </button>
          </>
        ) : (
          <>
            <button
              type="button"
              className="pc-btn pc-ghost pc-btn-sm"
              onClick={() => openLoginModal("citizen")}
            >
              👤 User Login
            </button>
            <button
              type="button"
              className="pc-btn pc-ghost pc-btn-sm"
              onClick={() => openLoginModal("officer")}
            >
              🛡️ Officer Login
            </button>
          </>
        )}
      </div>
    </header>
    </>
  );
}
