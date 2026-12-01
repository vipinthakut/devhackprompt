export type ComplaintStatus = "Received" | "In progress" | "Closed";

export interface PublicComplaintRecord {
  tracking_id: string;
  ward: string;
  area: string;
  category: string;
  status: ComplaintStatus;
  is_repeat_candidate: boolean;
  linked_closed_complaint_id: string | null;
  created_at: string;
  closed_at: string | null;
  closing_remark: string | null;
  mobile_masked: string;
  photo_url: string | null;
  days_pending: number;
  sla_days_remaining: number;
  escalated_10d: boolean;
  escalated_at: string | null;
  officer_gmail_alert_sent: boolean;
  cm_helpline_ref: string | null;
  cm_helpline_number: string;
  officer_gmail: string;
}

export interface WardQualitySummary {
  ward: string;
  total: number;
  open: number;
  closed: number;
  repeat_candidates: number;
  overdue_10d: number;
  paper_closure_rate_pct: number;
}

export interface QualityAnalyticsReport {
  generated_at: string;
  sla_days: number;
  repeat_window_days: number;
  totals: {
    total_complaints: number;
    received: number;
    in_progress: number;
    closed: number;
    repeat_candidates: number;
    overdue_10d: number;
    paper_closure_rate_pct: number;
  };
  by_category: Record<string, number>;
  wards: WardQualitySummary[];
}
