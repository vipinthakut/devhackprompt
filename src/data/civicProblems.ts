import type { MpCity } from "@/context/AuthContext";

export interface CivicProblemType {
  id: string;
  label: string;
  hindiLabel: string;
  englishLabel: string;
  icon: string;
  color: string;
  sampleCount: number;
}

export const OFFICER_ALLOWED_PHONE = "+918085711318";
export const OFFICER_DISPLAY_PHONE = "8085711318";
export const COMPLAINT_RECEIVER_EMAIL = "v22354563@gmail.com";

export const CIVIC_PROBLEMS: CivicProblemType[] = [
  {
    id: "sadak-gaddha",
    label: "Sadak pe Gaddha (Road Pothole)",
    hindiLabel: "सड़क पर गड्ढा",
    englishLabel: "Road Pothole",
    icon: "🛣️",
    color: "#2457d6",
    sampleCount: 68,
  },
  {
    id: "bijli",
    label: "Bijli / Streetlight Problem",
    hindiLabel: "बिजली / स्ट्रीटलाइट समस्या",
    englishLabel: "Electricity & Streetlight",
    icon: "⚡",
    color: "#e9a23b",
    sampleCount: 44,
  },
  {
    id: "naali-pani",
    label: "Naali ka Pani / Water Overflow",
    hindiLabel: "नाली का पानी बाहर आना",
    englishLabel: "Drain Water Overflow",
    icon: "💧",
    color: "#0ea5e9",
    sampleCount: 39,
  },
  {
    id: "naali-chowk",
    label: "Naali Chowk ho Jana (Blocked Drain)",
    hindiLabel: "नाली चोक हो जाना",
    englishLabel: "Choked / Blocked Drain",
    icon: "🚧",
    color: "#d93646",
    sampleCount: 34,
  },
  {
    id: "kachra-safai",
    label: "Kachra / Safai Samasya (Garbage)",
    hindiLabel: "कचरा व सफाई समस्या",
    englishLabel: "Garbage & Sanitation",
    icon: "🧹",
    color: "#15966a",
    sampleCount: 27,
  },
  {
    id: "peene-ka-pani",
    label: "Peene ke Pani ki Pipeline Leakage",
    hindiLabel: "पीने के पानी की पाइपलाइन लीकेज",
    englishLabel: "Drinking Water Pipeline Leak",
    icon: "🚰",
    color: "#6366f1",
    sampleCount: 25,
  },
];

export const MP_CITIES: MpCity[] = ["Bhopal", "Indore", "Ujjain", "Mandideep"];

export const CITY_AREAS_MAP: Record<MpCity, string[]> = {
  Bhopal: [
    "MP Nagar Zone II (Ward 45)",
    "Kolar Road (Ward 80)",
    "Arera Colony E-4 (Ward 46)",
    "BHEL Govindpura (Ward 62)",
    "New Market TT Nagar (Ward 31)",
    "Rani Kamlapati / Habibganj (Ward 44)",
  ],
  Indore: [
    "Vijay Nagar Square (Ward 36)",
    "Rajwada Heritage Chowk (Ward 58)",
    "Palasia Main Road (Ward 41)",
    "Bhawarkuan Square (Ward 64)",
    "AB Road LIG (Ward 44)",
    "Super Corridor (Ward 17)",
  ],
  Ujjain: [
    "Freeganj Tower Chowk (Ward 34)",
    "Mahakal Lok Approach (Ward 19)",
    "Nanakheda Bus Stand (Ward 42)",
    "Dewas Gate Crossing (Ward 27)",
    "Rishi Nagar (Ward 45)",
  ],
  Mandideep: [
    "Industrial Area Sector A (Ward 08)",
    "NH-46 Service Road (Ward 11)",
    "Satlapur Residential Colony (Ward 05)",
    "Mandideep Bus Stand (Ward 03)",
    "Indus Town Phase 2 (Ward 14)",
  ],
};

export interface CityStatBaseline {
  city: MpCity;
  total: number;
  resolved: number;
  repeat30d: number;
  flags: number;
  avgSolveDays: number;
}

export const CITY_BASELINES: CityStatBaseline[] = [
  {
    city: "Bhopal",
    total: 64,
    resolved: 48,
    repeat30d: 7,
    flags: 3,
    avgSolveDays: 4.1,
  },
  {
    city: "Indore",
    total: 58,
    resolved: 49,
    repeat30d: 5,
    flags: 2,
    avgSolveDays: 3.2,
  },
  {
    city: "Ujjain",
    total: 42,
    resolved: 31,
    repeat30d: 5,
    flags: 2,
    avgSolveDays: 4.4,
  },
  {
    city: "Mandideep",
    total: 39,
    resolved: 27,
    repeat30d: 6,
    flags: 3,
    avgSolveDays: 4.8,
  },
];
