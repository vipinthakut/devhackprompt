import Link from "next/link";
import "./paper-closure.css";

export default function NotFound() {
  return (
    <main
      id="main-content"
      className="pc-root"
      style={{ display: "grid", placeItems: "center", padding: "32px" }}
    >
      <div
        className="pc-story"
        style={{ padding: "36px", textAlign: "center", maxWidth: "460px" }}
      >
        <span className="pc-pill pc-pill-red">404 · PAGE NOT FOUND</span>
        <h1 style={{ margin: "14px 0 8px", fontSize: "26px", fontWeight: 800 }}>
          Route not found
        </h1>
        <p style={{ color: "#68758a", margin: "0 0 22px", fontSize: "14px" }}>
          This website includes Home, Solved Archive, MP Cities, Citizen Portal,
          and Complaint Filing pages.
        </p>
        <div
          style={{
            display: "flex",
            gap: "10px",
            justifyContent: "center",
            flexWrap: "wrap",
          }}
        >
          <Link
            href="/"
            className="pc-btn pc-primary"
            style={{ textDecoration: "none" }}
          >
            Go to Home
          </Link>
          <Link
            href="/archive"
            className="pc-btn pc-ghost"
            style={{ textDecoration: "none" }}
          >
            Solved Archive
          </Link>
        </div>
      </div>
    </main>
  );
}
