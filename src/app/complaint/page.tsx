import type { Metadata } from "next";
import { ComplaintFilingClient } from "@/components/ComplaintFilingClient";
import "../paper-closure.css";

export const metadata: Metadata = {
  title: "File a Civic Complaint Online | GroundTruth",
  description:
    "Report garbage, road, drainage, water or streetlight problems in your ward. Get a tracking ID and see whether the fix really holds.",
};

export default function ComplaintPage() {
  return <ComplaintFilingClient />;
}
