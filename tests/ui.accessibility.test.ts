import assert from "node:assert/strict";
import { describe, it } from "node:test";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { SiteFooter } from "@/components/SiteFooter";
import { CityGraphPanel } from "@/components/CityGraphPanel";
import { WalkthroughVideoPlayer } from "@/components/WalkthroughVideoPlayer";
import NotFound from "@/app/not-found";
import type { CitizenComplaint } from "@/context/AuthContext";

describe("UI Rendering, XSS Escaping & Accessibility Checks", () => {
  it("renders SiteFooter with accessible landmarks and privacy notice", () => {
    const html = renderToStaticMarkup(React.createElement(SiteFooter));
    assert.ok(html.includes('<footer class="gt-footer" aria-label="Site footer">'));
    assert.ok(html.includes('<nav class="gt-footer-col" aria-label="Product links">'));
    assert.ok(html.includes('href="/complaint"'));
    assert.ok(html.includes("never published"));
  });

  it("renders NotFound page with <main> landmark and single <h1>", () => {
    const html = renderToStaticMarkup(React.createElement(NotFound));
    assert.ok(html.includes('<main id="main-content"'));
    const h1Matches = html.match(/<h1[\s>]/g) ?? [];
    assert.equal(h1Matches.length, 1, "NotFound page must contain exactly one <h1>");
    assert.ok(html.includes("Route not found"));
  });

  it("renders CityGraphPanel with keyboard-accessible chart groups and safely escapes XSS payloads", () => {
    const maliciousComplaints: CitizenComplaint[] = [
      {
        id: "c-1",
        ticketCode: "BPL-1234",
        userId: "u-1",
        reporterName: "<script>alert('xss')</script>",
        reporterEmail: "test@example.com",
        reporterPhone: "+919876543210",
        city: "Bhopal",
        ward: "Ward 45",
        category: "Sadak pe Gaddha (Road Pothole)",
        description: "<img src=x onerror=alert(1)>",
        status: "Open",
        closingRemark: "",
        isPaperClosureFlag: true,
        repeatOfTicket: "BPL-0001",
        daysSincePrevious: 12,
        createdAtMs: Date.now(),
      },
    ];

    const html = renderToStaticMarkup(
      React.createElement(CityGraphPanel, { complaints: maliciousComplaints })
    );

    assert.ok(html.includes('role="img"'));
    assert.ok(html.includes('role="button"'));
    assert.ok(html.includes('tabindex="0"'));
    assert.ok(html.includes("Bhopal: 65 total complaints"));
    assert.equal(html.includes("<script>"), false, "No raw script tags may render");
    assert.equal(html.includes("onerror="), false, "No raw event handlers may render");
  });

  it("renders WalkthroughVideoPlayer with labeled scrubber and accessible controls", () => {
    const html = renderToStaticMarkup(React.createElement(WalkthroughVideoPlayer));
    assert.ok(html.includes('aria-label="Website working video demo"'));
    assert.ok(html.includes('aria-label="Video timeline scrubber"'));
    assert.ok(html.includes('aria-label="Pause walkthrough video"'));
  });
});
