"use client";

import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  ConfirmationResult,
  GoogleAuthProvider,
  onAuthStateChanged,
  RecaptchaVerifier,
  signInWithPhoneNumber,
  signInWithPopup,
  signOut,
  updateProfile,
  User,
} from "firebase/auth";
import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  getDoc,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
} from "firebase/firestore";
import { auth, db, isFirebaseConfigured } from "@/lib/firebase";
import {
  checkRateLimit,
  generateSecureTicketCode,
  isSafeMediaUrl,
  sanitizePhone,
  sanitizeText,
} from "@/lib/security";
import {
  COMPLAINT_RECEIVER_EMAIL,
  OFFICER_ALLOWED_PHONE,
} from "@/data/civicProblems";
import { ArchiveCase } from "@/data/archiveMedia";

export type MpCity = "Bhopal" | "Indore" | "Ujjain" | "Mandideep";
export type LoginModalRole = "citizen" | "officer";

const ALLOWED_CITIES = new Set<MpCity>([
  "Bhopal",
  "Indore",
  "Ujjain",
  "Mandideep",
]);

export interface CitizenProfile {
  uid: string;
  name: string;
  email: string;
  phoneNumber: string;
  authProvider: "google" | "phone";
}

export interface CitizenComplaint {
  id: string;
  ticketCode: string;
  userId: string;
  reporterName: string;
  reporterEmail: string;
  reporterPhone: string;
  city: MpCity;
  ward: string;
  category: string;
  description: string;
  status: "Open" | "Resolved";
  closingRemark: string;
  isPaperClosureFlag: boolean;
  repeatOfTicket: string;
  daysSincePrevious: number | null;
  createdAtMs: number;
}

export interface OfficerLocalUpdate {
  id: string;
  title: string;
  message: string;
  city: MpCity | "All MP";
  ward: string;
  category: string;
  statusLabel: string;
  createdAtMs: number;
}

export interface NewOfficerUpdateInput {
  title: string;
  message: string;
  city: MpCity | "All MP";
  ward: string;
  category: string;
  statusLabel: string;
}

export interface NewArchiveMediaInput {
  ticketCode: string;
  title: string;
  city: MpCity;
  ward: string;
  category: string;
  mediaType: "photo" | "video";
  year: number;
  solvedDate: string;
  solvedDuration: string;
  beforeImage: string;
  afterImage: string;
  summary: string;
}

export interface SubmitComplaintInput {
  city: MpCity;
  ward: string;
  category: string;
  description: string;
}

export interface ComplaintSubmitResult {
  ticketCode: string;
  flagged: boolean;
  repeatOf: string;
  emailDispatched: boolean;
  mailtoHref: string;
}

interface AuthContextValue {
  user: User | null;
  profile: CitizenProfile | null;
  isOfficer: boolean;
  loadingAuth: boolean;
  complaints: CitizenComplaint[];
  officerUpdates: OfficerLocalUpdate[];
  customArchiveCases: ArchiveCase[];
  hiddenBuiltInArchiveIds: string[];
  syncWarning: string | null;
  isLoginModalOpen: boolean;
  loginModalRole: LoginModalRole;
  openLoginModal: (role?: LoginModalRole) => void;
  setIsLoginModalOpen: (open: boolean) => void;
  isComplaintModalOpen: boolean;
  setIsComplaintModalOpen: (open: boolean) => void;
  defaultComplaintCity: MpCity;
  setDefaultComplaintCity: (city: MpCity) => void;
  signInWithGmail: () => Promise<CitizenProfile>;
  saveCitizenDetails: (
    name: string,
    phoneNumber: string
  ) => Promise<CitizenProfile>;
  sendPhoneOtp: (
    name: string,
    phoneNumber: string,
    recaptchaContainerId: string,
    options?: { officerOnly?: boolean }
  ) => Promise<void>;
  verifyPhoneOtp: (otp: string) => Promise<CitizenProfile>;
  resetOtpFlow: () => void;
  otpSentTo: string | null;
  pendingName: string;
  logout: () => Promise<void>;
  submitComplaint: (
    input: SubmitComplaintInput
  ) => Promise<ComplaintSubmitResult>;
  markComplaintResolved: (
    complaintId: string,
    closingRemark: string
  ) => Promise<void>;
  deleteComplaint: (complaintId: string) => Promise<void>;
  publishOfficerUpdate: (input: NewOfficerUpdateInput) => Promise<void>;
  deleteOfficerUpdate: (updateId: string) => Promise<void>;
  addArchiveMedia: (input: NewArchiveMediaInput) => Promise<void>;
  removeArchiveMedia: (caseId: string, isBuiltIn: boolean) => Promise<void>;
  restoreBuiltInArchive: (caseId: string) => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

const SESSION_PHONE_KEY = "pc-citizen-session-phone";
const FIREBASE_UNAVAILABLE_MESSAGE =
  "Firebase Authentication is not configured in this environment. Add your NEXT_PUBLIC_FIREBASE_* values to .env.local and restart the server.";

function requireAuth() {
  if (!auth || !isFirebaseConfigured) {
    throw new Error(FIREBASE_UNAVAILABLE_MESSAGE);
  }
  return auth;
}

function requireDb() {
  if (!db) {
    throw new Error(
      "Cloud database is not configured in this environment. Add your NEXT_PUBLIC_FIREBASE_* values to .env.local and restart the server."
    );
  }
  return db;
}

declare global {
  interface Window {
    recaptchaVerifier?: RecaptchaVerifier | null;
    recaptchaWidgetId?: number | null;
    confirmationResult?: ConfirmationResult | null;
    grecaptcha?: {
      reset: (widgetId?: number) => void;
    };
  }
}

function formatAuthError(err: unknown): string {
  const code =
    typeof err === "object" && err !== null && "code" in err
      ? String((err as { code?: string }).code)
      : "";
  switch (code) {
    case "auth/popup-closed-by-user":
      return "Sign-in window was closed before completing login.";
    case "auth/popup-blocked":
      return "Sign-in popup was blocked by your browser. Allow popups and retry.";
    case "auth/invalid-phone-number":
      return "Enter a valid mobile number with country code (for example +91 8085711318).";
    case "auth/missing-phone-number":
      return "Please enter a valid mobile number.";
    case "auth/operation-not-allowed":
      return "This sign-in method is currently unavailable. Please contact the administrator.";
    case "auth/billing-not-enabled":
      return "SMS verification requires active SMS billing or configured test numbers.";
    case "auth/unauthorized-domain":
      return "This domain is not authorized for sign-in.";
    case "auth/too-many-requests":
      return "Too many login attempts detected. Please wait a minute and retry.";
    case "auth/invalid-verification-code":
      return "Incorrect 6-digit OTP code. Check the SMS received on your mobile and try again.";
    case "auth/code-expired":
      return "Verification code expired. Please request a new OTP.";
    case "auth/captcha-check-failed":
      return "Security verification failed. Please retry.";
    case "auth/invalid-app-credential":
    case "auth/missing-client-identifier":
      return "Browser security check could not complete. Refresh the page and try again.";
    case "auth/quota-exceeded":
      return "Daily SMS quota reached. Please try again later.";
    case "auth/network-request-failed":
      return "Network error while contacting verification service. Check your connection.";
    default:
      if (
        err instanceof Error &&
        (err.message === FIREBASE_UNAVAILABLE_MESSAGE ||
          !/firebase|firestore/i.test(err.message))
      ) {
        return err.message;
      }
      return "Unable to verify your account right now. Please try again.";
  }
}

function cityPrefix(city: MpCity): string {
  switch (city) {
    case "Bhopal":
      return "BPL";
    case "Indore":
      return "IDR";
    case "Ujjain":
      return "UJN";
    case "Mandideep":
      return "MDP";
  }
}

function readSessionPhone(uid: string): string {
  try {
    const raw = window.sessionStorage.getItem(SESSION_PHONE_KEY);
    if (!raw) return "";
    const data = JSON.parse(raw) as { uid?: string; phone?: string };
    return data.uid === uid && typeof data.phone === "string" ? data.phone : "";
  } catch {
    return "";
  }
}

function writeSessionPhone(uid: string, phone: string) {
  try {
    window.sessionStorage.setItem(
      SESSION_PHONE_KEY,
      JSON.stringify({ uid, phone })
    );
  } catch {
    // Ignore storage errors
  }
}

function clearSessionPhone() {
  try {
    window.sessionStorage.removeItem(SESSION_PHONE_KEY);
  } catch {
    // Ignore storage errors
  }
}

function parseCity(val: unknown): MpCity {
  const s = String(val ?? "Bhopal");
  if (s === "Indore" || s === "Ujjain" || s === "Mandideep") return s;
  return "Bhopal";
}

function buildMailtoLink(params: {
  ticketCode: string;
  city: MpCity;
  ward: string;
  category: string;
  description: string;
  reporterName: string;
  reporterEmail: string;
  reporterPhone: string;
  flagged: boolean;
  repeatOf: string;
}): string {
  const subject = `[Paper-Closure Detector] Complaint #${params.ticketCode} — ${params.category} (${params.city})`;
  const body = [
    `Ticket ID: #${params.ticketCode}`,
    `City: ${params.city}`,
    `Ward / Locality: ${params.ward}`,
    `Problem Type: ${params.category}`,
    `Description: ${params.description}`,
    `Citizen Name: ${params.reporterName}`,
    `Citizen Gmail: ${params.reporterEmail || "Not provided"}`,
    `Citizen Mobile: ${params.reporterPhone}`,
    `30-Day Paper-Closure Flag: ${
      params.flagged ? `YES (Repeat of #${params.repeatOf})` : "No"
    }`,
  ].join("\n");

  return `mailto:${COMPLAINT_RECEIVER_EMAIL}?subject=${encodeURIComponent(
    subject
  )}&body=${encodeURIComponent(body)}`;
}

async function sendComplaintEmailNotification(params: {
  ticketCode: string;
  city: MpCity;
  ward: string;
  category: string;
  description: string;
  reporterName: string;
  reporterEmail: string;
  reporterPhone: string;
  flagged: boolean;
  repeatOf: string;
}): Promise<boolean> {
  try {
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), 7000);
    const res = await fetch(
      `https://formsubmit.co/ajax/${COMPLAINT_RECEIVER_EMAIL}`,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Accept: "application/json",
        },
        signal: controller.signal,
        body: JSON.stringify({
          _subject: `[Paper-Closure Detector] Complaint #${params.ticketCode} — ${params.category} (${params.city})`,
          _template: "table",
          _captcha: "false",
          Ticket: `#${params.ticketCode}`,
          City: params.city,
          Ward: params.ward,
          Problem: params.category,
          Description: params.description,
          Citizen_Name: params.reporterName,
          Citizen_Gmail: params.reporterEmail || "Phone Verified Account",
          Citizen_Mobile: params.reporterPhone,
          Paper_Closure_Flag: params.flagged
            ? `FLAGGED — Repeat of #${params.repeatOf}`
            : "Standard New Complaint",
        }),
      }
    );
    window.clearTimeout(timer);
    return res.ok;
  } catch {
    return false;
  }
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<CitizenProfile | null>(null);
  const [loadingAuth, setLoadingAuth] = useState(true);
  const [complaints, setComplaints] = useState<CitizenComplaint[]>([]);
  const [officerUpdates, setOfficerUpdates] = useState<OfficerLocalUpdate[]>([]);
  const [customArchiveCases, setCustomArchiveCases] = useState<ArchiveCase[]>([]);
  const [hiddenBuiltInArchiveIds, setHiddenBuiltInArchiveIds] = useState<
    string[]
  >([]);
  const [syncWarning, setSyncWarning] = useState<string | null>(null);

  const [isLoginModalOpen, setIsLoginModalOpen] = useState(false);
  const [loginModalRole, setLoginModalRole] =
    useState<LoginModalRole>("citizen");
  const [isComplaintModalOpen, setIsComplaintModalOpen] = useState(false);
  const [defaultComplaintCity, setDefaultComplaintCity] =
    useState<MpCity>("Bhopal");

  const [otpSentTo, setOtpSentTo] = useState<string | null>(null);
  const [pendingName, setPendingName] = useState("");
  const confirmationRef = useRef<ConfirmationResult | null>(null);

  // Cryptographically backed Officer check: ONLY verified Phone Auth for +918085711318
  const isOfficer = useMemo(() => {
    if (!user) return false;
    return (
      user.phoneNumber === OFFICER_ALLOWED_PHONE &&
      user.providerData.some((p) => p.providerId === "phone")
    );
  }, [user]);

  const openLoginModal = useCallback((role: LoginModalRole = "citizen") => {
    setLoginModalRole(role);
    setIsLoginModalOpen(true);
  }, []);

  const clearRecaptcha = useCallback((containerId?: string) => {
    if (typeof window !== "undefined") {
      if (window.recaptchaVerifier) {
        try {
          window.recaptchaVerifier.clear();
        } catch {
          // Ignore clear errors if DOM node was unmounted
        }
        window.recaptchaVerifier = null;
      }
      window.recaptchaWidgetId = null;
      window.confirmationResult = null;
    }
    if (typeof document !== "undefined" && containerId) {
      const host = document.getElementById(containerId);
      host?.replaceChildren();
    }
  }, []);

  const resetRecaptchaWidget = useCallback(async () => {
    if (typeof window === "undefined") return;
    try {
      if (
        typeof window.recaptchaWidgetId === "number" &&
        typeof window.grecaptcha?.reset === "function"
      ) {
        window.grecaptcha.reset(window.recaptchaWidgetId);
        return;
      }
      if (window.recaptchaVerifier) {
        const widgetId = await window.recaptchaVerifier.render();
        window.recaptchaWidgetId = widgetId;
        window.grecaptcha?.reset(widgetId);
      }
    } catch {
      // Fallback handled on next render
    }
  }, []);

  const ensureRecaptchaVerifier = useCallback(
    async (recaptchaContainerId: string): Promise<RecaptchaVerifier> => {
      const activeAuth = requireAuth();
      activeAuth.useDeviceLanguage();

      const host = document.getElementById(recaptchaContainerId);
      if (!host) {
        throw new Error("Security check failed to load. Please reopen login.");
      }

      if (window.recaptchaVerifier && host.childElementCount > 0) {
        await resetRecaptchaWidget();
        return window.recaptchaVerifier;
      }

      clearRecaptcha(recaptchaContainerId);
      host.replaceChildren();
      const freshEl = document.createElement("div");
      host.appendChild(freshEl);

      const verifier = new RecaptchaVerifier(activeAuth, freshEl, {
        size: "invisible",
        callback: () => {
          // reCAPTCHA solved; signInWithPhoneNumber proceeds
        },
        "expired-callback": () => {
          void resetRecaptchaWidget();
        },
      });
      window.recaptchaVerifier = verifier;
      const widgetId = await verifier.render();
      window.recaptchaWidgetId = widgetId;
      return verifier;
    },
    [clearRecaptcha, resetRecaptchaWidget]
  );

  const persistUserRecord = useCallback(async (next: CitizenProfile) => {
    if (next.phoneNumber) {
      writeSessionPhone(next.uid, next.phoneNumber);
    }
    if (!db) return;
    const userRef = doc(db, "users", next.uid);
    try {
      const existing = await getDoc(userRef);
      if (!existing.exists()) {
        await setDoc(userRef, {
          uid: next.uid,
          name: next.name,
          email: next.email,
          phoneNumber: next.phoneNumber,
          authProvider: next.authProvider,
          createdAt: serverTimestamp(),
          lastLoginAt: serverTimestamp(),
        });
      } else {
        await updateDoc(userRef, {
          name: next.name,
          email: next.email,
          phoneNumber: next.phoneNumber,
          authProvider: next.authProvider,
          lastLoginAt: serverTimestamp(),
        });
      }
      setSyncWarning(null);
    } catch {
      setSyncWarning(
        "Cloud storage sync is temporarily unavailable. Your session remains active."
      );
    }
  }, []);

  // Auth state observer
  useEffect(() => {
    if (!auth) {
      setLoadingAuth(false);
      return;
    }
    const unsubscribe = onAuthStateChanged(auth, async (signedUser) => {
      setUser(signedUser);
      if (!signedUser) {
        setProfile(null);
        setComplaints([]);
        setSyncWarning(null);
        setLoadingAuth(false);
        return;
      }

      const cachedPhone = readSessionPhone(signedUser.uid);
      const isGoogle = signedUser.providerData.some(
        (p) => p.providerId === "google.com"
      );
      const isVerifiedOfficer =
        signedUser.phoneNumber === OFFICER_ALLOWED_PHONE &&
        signedUser.providerData.some((p) => p.providerId === "phone");

      const fallbackProfile: CitizenProfile = {
        uid: signedUser.uid,
        name: sanitizeText(
          signedUser.displayName ||
            (isVerifiedOfficer ? "Municipal Audit Officer" : "Verified Citizen"),
          120
        ),
        email: sanitizeText(signedUser.email || "", 160),
        phoneNumber: signedUser.phoneNumber || cachedPhone || "",
        authProvider: isGoogle ? "google" : "phone",
      };
      setProfile(fallbackProfile);
      setLoadingAuth(false);

      if (!db) return;
      try {
        const snap = await getDoc(doc(db, "users", signedUser.uid));
        if (snap.exists()) {
          const data = snap.data();
          const merged: CitizenProfile = {
            uid: signedUser.uid,
            name:
              typeof data.name === "string" && data.name.trim()
                ? sanitizeText(data.name, 120)
                : fallbackProfile.name,
            email:
              typeof data.email === "string"
                ? sanitizeText(data.email, 160)
                : fallbackProfile.email,
            phoneNumber:
              typeof data.phoneNumber === "string" && data.phoneNumber.trim()
                ? data.phoneNumber
                : fallbackProfile.phoneNumber,
            authProvider:
              data.authProvider === "phone"
                ? "phone"
                : fallbackProfile.authProvider,
          };
          setProfile(merged);
          if (merged.phoneNumber) {
            writeSessionPhone(signedUser.uid, merged.phoneNumber);
          }
        }
        setSyncWarning(null);
      } catch {
        setSyncWarning(null);
      }
    });

    return () => unsubscribe();
  }, []);

  // Complaints stream: ALL complaints for verified Officer (+918085711318), own complaints only for Citizens
  useEffect(() => {
    if (!user || !db) return;
    const q = isOfficer
      ? query(collection(db, "complaints"))
      : query(collection(db, "complaints"), where("userId", "==", user.uid));

    const unsub = onSnapshot(
      q,
      (snapshot) => {
        const rows: CitizenComplaint[] = snapshot.docs.map((docSnap) => {
          const d = docSnap.data();
          const createdTs = d.createdAt as Timestamp | undefined;
          return {
            id: docSnap.id,
            ticketCode: String(d.ticketCode ?? "BPL-100"),
            userId: String(d.userId ?? user.uid),
            reporterName: String(d.reporterName ?? ""),
            reporterEmail: String(d.reporterEmail ?? ""),
            reporterPhone: String(d.reporterPhone ?? ""),
            city: parseCity(d.city),
            ward: String(d.ward ?? "Ward 12"),
            category: String(d.category ?? "Sadak pe Gaddha (Road Pothole)"),
            description: String(d.description ?? ""),
            status: d.status === "Resolved" ? "Resolved" : "Open",
            closingRemark: String(d.closingRemark ?? ""),
            isPaperClosureFlag: Boolean(d.isPaperClosureFlag),
            repeatOfTicket: String(d.repeatOfTicket ?? ""),
            daysSincePrevious:
              typeof d.daysSincePrevious === "number"
                ? d.daysSincePrevious
                : null,
            createdAtMs: createdTs?.toMillis ? createdTs.toMillis() : Date.now(),
          };
        });
        rows.sort((a, b) => b.createdAtMs - a.createdAtMs);
        setComplaints(rows);
        setSyncWarning(null);
      },
      () => {
        setSyncWarning(
          "Live complaint sync is currently paused. Your account remains securely verified."
        );
      }
    );
    return () => unsub();
  }, [user, isOfficer]);

  // Public stream: Officer Local Dashboard Updates (pushed by Officer for all citizens)
  useEffect(() => {
    if (!db) return;
    const unsub = onSnapshot(
      collection(db, "officer_updates"),
      (snapshot) => {
        const rows: OfficerLocalUpdate[] = snapshot.docs.map((docSnap) => {
          const d = docSnap.data();
          const createdTs = d.createdAt as Timestamp | undefined;
          const rawCity = String(d.city ?? "All MP");
          const city: MpCity | "All MP" =
            rawCity === "Bhopal" ||
            rawCity === "Indore" ||
            rawCity === "Ujjain" ||
            rawCity === "Mandideep"
              ? rawCity
              : "All MP";
          return {
            id: docSnap.id,
            title: String(d.title ?? ""),
            message: String(d.message ?? ""),
            city,
            ward: String(d.ward ?? ""),
            category: String(d.category ?? ""),
            statusLabel: String(d.statusLabel ?? "Field Update"),
            createdAtMs: createdTs?.toMillis ? createdTs.toMillis() : Date.now(),
          };
        });
        rows.sort((a, b) => b.createdAtMs - a.createdAtMs);
        setOfficerUpdates(rows);
      },
      () => {
        // Ignore silent public stream errors if offline
      }
    );
    return () => unsub();
  }, []);

  // Public stream: Officer-added Archive Media (images & videos)
  useEffect(() => {
    if (!db) return;
    const unsubMedia = onSnapshot(
      collection(db, "archive_media"),
      (snapshot) => {
        const rows: ArchiveCase[] = snapshot.docs.map((docSnap) => {
          const d = docSnap.data();
          const yrNum = Number(d.year ?? 2026);
          const safeYear: ArchiveCase["year"] =
            yrNum === 2021 ||
            yrNum === 2022 ||
            yrNum === 2023 ||
            yrNum === 2024 ||
            yrNum === 2025 ||
            yrNum === 2026
              ? yrNum
              : 2026;
          return {
            id: docSnap.id,
            ticketCode: String(d.ticketCode ?? "MP-NEW"),
            title: String(d.title ?? "Verified Field Repair"),
            city: parseCity(d.city),
            ward: String(d.ward ?? ""),
            category: String(d.category ?? "Sadak pe Gaddha (Road Pothole)"),
            mediaType: d.mediaType === "video" ? "video" : "photo",
            year: safeYear,
            solvedDate: String(d.solvedDate ?? "Today"),
            solvedDuration: String(d.solvedDuration ?? "Solved in 3 days"),
            durationLabel: d.mediaType === "video" ? "Video Proof" : undefined,
            beforeImage: String(d.beforeImage ?? "/media/bhopal-mpnagar-before.jpg"),
            afterImage: String(d.afterImage ?? "/media/bhopal-mpnagar-after.jpg"),
            wasPaperClosure: false,
            paperClosureNote: "Published by Verified Municipal Officer",
            verifiedByCount: 1,
            officerRemark: "Uploaded via Officer Dashboard",
            summary: String(d.summary ?? ""),
          };
        });
        setCustomArchiveCases(rows);
      },
      () => {
        // Ignore offline errors
      }
    );

    const unsubHidden = onSnapshot(
      collection(db, "archive_hidden"),
      (snapshot) => {
        const ids = snapshot.docs
          .filter((docSnap) => docSnap.data()?.hidden === true)
          .map((docSnap) => docSnap.id);
        setHiddenBuiltInArchiveIds(ids);
      },
      () => {
        // Ignore offline errors
      }
    );

    return () => {
      unsubMedia();
      unsubHidden();
    };
  }, []);

  const signInWithGmail = useCallback(async (): Promise<CitizenProfile> => {
    const rl = checkRateLimit("gmail-signin", 8, 5 * 60 * 1000);
    if (!rl.allowed) {
      throw new Error(
        `Too many sign-in attempts. Please retry in ${rl.retryAfterSec}s.`
      );
    }

    try {
      const activeAuth = requireAuth();
      const provider = new GoogleAuthProvider();
      provider.setCustomParameters({ prompt: "select_account" });
      const result = await signInWithPopup(activeAuth, provider);
      const signedInUser = result.user;
      const existingPhone =
        signedInUser.phoneNumber || readSessionPhone(signedInUser.uid) || "";

      const nextProfile: CitizenProfile = {
        uid: signedInUser.uid,
        name: sanitizeText(signedInUser.displayName || "Verified Citizen", 120),
        email: sanitizeText(signedInUser.email || "", 160),
        phoneNumber: existingPhone,
        authProvider: "google",
      };

      setProfile(nextProfile);
      await persistUserRecord(nextProfile);
      return nextProfile;
    } catch (err) {
      throw new Error(formatAuthError(err));
    }
  }, [persistUserRecord]);

  const saveCitizenDetails = useCallback(
    async (name: string, phoneNumber: string): Promise<CitizenProfile> => {
      if (!user) {
        throw new Error("Please sign in with your account first.");
      }
      const cleanName = sanitizeText(name, 120);
      const formattedPhone = sanitizePhone(phoneNumber);
      if (!cleanName) {
        throw new Error("Please enter your full name.");
      }
      if (!formattedPhone) {
        throw new Error(
          "Please enter a valid mobile number (for example +91 9876543210)."
        );
      }

      if (user.displayName !== cleanName) {
        try {
          await updateProfile(user, { displayName: cleanName });
        } catch {
          // Non-fatal
        }
      }

      const nextProfile: CitizenProfile = {
        uid: user.uid,
        name: cleanName,
        email: sanitizeText(user.email || profile?.email || "", 160),
        phoneNumber: formattedPhone,
        authProvider: profile?.authProvider ?? "google",
      };

      setProfile(nextProfile);
      await persistUserRecord(nextProfile);
      return nextProfile;
    },
    [user, profile, persistUserRecord]
  );

  const sendPhoneOtp = useCallback(
    async (
      name: string,
      phoneNumber: string,
      recaptchaContainerId: string,
      options?: { officerOnly?: boolean }
    ) => {
      const rl = checkRateLimit("phone-otp", 6, 10 * 60 * 1000);
      if (!rl.allowed) {
        throw new Error(
          `OTP rate limit reached. Please wait ${rl.retryAfterSec}s before trying again.`
        );
      }

      const cleanName = sanitizeText(
        name || (options?.officerOnly ? "Municipal Audit Officer" : ""),
        120
      );
      const cleanPhone = sanitizePhone(phoneNumber);
      if (!cleanName) {
        throw new Error("Please enter your full name.");
      }
      if (!cleanPhone) {
        throw new Error(
          "Enter a valid mobile number with country code (for example +91 8085711318)."
        );
      }

      // STRICT Officer Mobile Gate: ONLY +918085711318 can request Officer OTP
      if (options?.officerOnly && cleanPhone !== OFFICER_ALLOWED_PHONE) {
        throw new Error(
          "Access denied: Only the authorized Officer mobile number is allowed for Officer Login."
        );
      }

      try {
        const activeAuth = requireAuth();
        const appVerifier = await ensureRecaptchaVerifier(recaptchaContainerId);
        const confirmationResult = await signInWithPhoneNumber(
          activeAuth,
          cleanPhone,
          appVerifier
        );
        confirmationRef.current = confirmationResult;
        window.confirmationResult = confirmationResult;
        setPendingName(cleanName);
        setOtpSentTo(cleanPhone);
      } catch (err) {
        await resetRecaptchaWidget();
        throw new Error(formatAuthError(err));
      }
    },
    [ensureRecaptchaVerifier, resetRecaptchaWidget]
  );

  const verifyPhoneOtp = useCallback(
    async (otp: string): Promise<CitizenProfile> => {
      const cleanOtp = otp.replace(/\D/g, "").slice(0, 6);
      if (!/^\d{6}$/.test(cleanOtp)) {
        throw new Error("Enter the 6-digit OTP sent to your mobile number.");
      }
      const activeConfirmation =
        confirmationRef.current ??
        (typeof window !== "undefined" ? window.confirmationResult ?? null : null);
      if (!activeConfirmation) {
        throw new Error("Verification session expired. Request a new OTP.");
      }

      try {
        const credential = await activeConfirmation.confirm(cleanOtp);
        const signedInUser = credential.user;
        const isOfficerVerified =
          signedInUser.phoneNumber === OFFICER_ALLOWED_PHONE;
        const finalName = sanitizeText(
          pendingName ||
            signedInUser.displayName ||
            (isOfficerVerified ? "Municipal Audit Officer" : "Verified Citizen"),
          120
        );
        const finalPhone = signedInUser.phoneNumber || otpSentTo || "";

        if (finalName && signedInUser.displayName !== finalName) {
          await updateProfile(signedInUser, { displayName: finalName });
        }

        const savedProfile: CitizenProfile = {
          uid: signedInUser.uid,
          name: finalName,
          email: sanitizeText(signedInUser.email || "", 160),
          phoneNumber: finalPhone,
          authProvider: "phone",
        };
        setProfile(savedProfile);
        await persistUserRecord(savedProfile);
        confirmationRef.current = null;
        setOtpSentTo(null);
        clearRecaptcha("pc-recaptcha-container");
        return savedProfile;
      } catch (err) {
        throw new Error(formatAuthError(err));
      }
    },
    [pendingName, otpSentTo, clearRecaptcha, persistUserRecord]
  );

  const resetOtpFlow = useCallback(() => {
    confirmationRef.current = null;
    setOtpSentTo(null);
    clearRecaptcha("pc-recaptcha-container");
  }, [clearRecaptcha]);

  const logout = useCallback(async () => {
    if (auth) {
      await signOut(auth);
    }
    clearSessionPhone();
    setProfile(null);
    setComplaints([]);
    setSyncWarning(null);
    resetOtpFlow();
  }, [resetOtpFlow]);

  const submitComplaint = useCallback(
    async (input: SubmitComplaintInput): Promise<ComplaintSubmitResult> => {
      if (!user || !profile) {
        throw new Error("Please sign in first to file a complaint.");
      }
      if (!profile.phoneNumber || profile.phoneNumber.length < 7) {
        throw new Error(
          "Please add your mobile number in Citizen Login before filing a complaint."
        );
      }

      const rl = checkRateLimit("submit-complaint", 10, 5 * 60 * 1000);
      if (!rl.allowed) {
        throw new Error(
          `Submission limit reached. Please wait ${rl.retryAfterSec}s before filing another report.`
        );
      }

      if (!ALLOWED_CITIES.has(input.city)) {
        throw new Error("Please choose a valid city.");
      }

      const ward = sanitizeText(input.ward, 100);
      const category = sanitizeText(input.category, 100);
      const description = sanitizeText(input.description, 1000);
      if (!ward || !category || !description) {
        throw new Error("Please fill in locality/ward, issue type, and description.");
      }

      const nowMs = Date.now();
      const thirtyDaysMs = 30 * 24 * 60 * 60 * 1000;
      const previousResolved = complaints.find(
        (c) =>
          c.city === input.city &&
          c.ward.toLowerCase() === ward.toLowerCase() &&
          c.category.toLowerCase() === category.toLowerCase() &&
          c.status === "Resolved" &&
          nowMs - c.createdAtMs <= thirtyDaysMs
      );

      const isPaperClosureFlag = Boolean(previousResolved);
      const repeatOfTicket = previousResolved ? previousResolved.ticketCode : "";
      const daysSincePrevious = previousResolved
        ? Math.max(
            0,
            Math.round(
              (nowMs - previousResolved.createdAtMs) / (1000 * 60 * 60 * 24)
            )
          )
        : null;

      const ticketCode = generateSecureTicketCode(cityPrefix(input.city));
      const safeName = sanitizeText(profile.name, 120);
      const safeEmail = sanitizeText(profile.email, 160);

      try {
        const activeDb = requireDb();
        await addDoc(collection(activeDb, "complaints"), {
          ticketCode,
          userId: user.uid,
          reporterName: safeName,
          reporterEmail: safeEmail,
          reporterPhone: profile.phoneNumber,
          city: input.city,
          ward,
          category,
          description,
          status: "Open",
          closingRemark: "",
          isPaperClosureFlag,
          repeatOfTicket,
          daysSincePrevious,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      } catch {
        throw new Error(
          "Could not save your complaint right now. Please try again shortly."
        );
      }

      const mailParams = {
        ticketCode,
        city: input.city,
        ward,
        category,
        description,
        reporterName: safeName,
        reporterEmail: safeEmail,
        reporterPhone: profile.phoneNumber,
        flagged: isPaperClosureFlag,
        repeatOf: repeatOfTicket,
      };

      const emailDispatched = await sendComplaintEmailNotification(mailParams);
      const mailtoHref = buildMailtoLink(mailParams);

      return {
        ticketCode,
        flagged: isPaperClosureFlag,
        repeatOf: repeatOfTicket,
        emailDispatched,
        mailtoHref,
      };
    },
    [user, profile, complaints]
  );

  const markComplaintResolved = useCallback(
    async (complaintId: string, closingRemark: string) => {
      if (!user) throw new Error("Please sign in first.");
      const safeRemark = sanitizeText(
        closingRemark || "Marked resolved by ward officer",
        300
      );
      try {
        const activeDb = requireDb();
        await updateDoc(doc(activeDb, "complaints", complaintId), {
          status: "Resolved",
          closingRemark: safeRemark,
          updatedAt: serverTimestamp(),
        });
      } catch {
        throw new Error("Could not update ticket status right now.");
      }
    },
    [user]
  );

  const deleteComplaint = useCallback(
    async (complaintId: string) => {
      if (!isOfficer) {
        throw new Error("Only the authorized Officer can delete complaints.");
      }
      const activeDb = requireDb();
      await deleteDoc(doc(activeDb, "complaints", complaintId));
    },
    [isOfficer]
  );

  const publishOfficerUpdate = useCallback(
    async (input: NewOfficerUpdateInput) => {
      if (!isOfficer) {
        throw new Error(
          "Only the authorized Officer can push local dashboard updates."
        );
      }
      const title = sanitizeText(input.title, 140);
      const message = sanitizeText(input.message, 800);
      const ward = sanitizeText(input.ward, 100);
      const category = sanitizeText(input.category, 100);
      const statusLabel = sanitizeText(input.statusLabel || "Field Update", 40);
      if (!title || !message || !ward) {
        throw new Error("Please enter title, ward/area, and update details.");
      }

      const activeDb = requireDb();
      await addDoc(collection(activeDb, "officer_updates"), {
        title,
        message,
        city: input.city,
        ward,
        category,
        statusLabel,
        createdAt: serverTimestamp(),
      });
    },
    [isOfficer]
  );

  const deleteOfficerUpdate = useCallback(
    async (updateId: string) => {
      if (!isOfficer) {
        throw new Error("Only the authorized Officer can delete updates.");
      }
      const activeDb = requireDb();
      await deleteDoc(doc(activeDb, "officer_updates", updateId));
    },
    [isOfficer]
  );

  const addArchiveMedia = useCallback(
    async (input: NewArchiveMediaInput) => {
      if (!isOfficer) {
        throw new Error("Only the authorized Officer can add archive media.");
      }
      const title = sanitizeText(input.title, 160);
      const ticketCode = sanitizeText(input.ticketCode || "MP-NEW", 32);
      const ward = sanitizeText(input.ward, 100);
      const category = sanitizeText(input.category, 100);
      const solvedDate = sanitizeText(input.solvedDate || "Dec 2026", 40);
      const solvedDuration = sanitizeText(
        input.solvedDuration || "Solved in 3 days",
        60
      );
      const summary = sanitizeText(input.summary, 600);
      const beforeImage = input.beforeImage.trim().slice(0, 440000);
      const afterImage = input.afterImage.trim().slice(0, 440000);

      if (!title || !ward || !summary || !afterImage) {
        throw new Error("Please provide title, ward, summary, and an image or video cover.");
      }
      if (!isSafeMediaUrl(afterImage) || (beforeImage && !isSafeMediaUrl(beforeImage))) {
        throw new Error(
          "Only HTTPS URLs, /media/ assets, or non-SVG image/video uploads are permitted."
        );
      }

      const activeDb = requireDb();
      await addDoc(collection(activeDb, "archive_media"), {
        ticketCode,
        title,
        city: input.city,
        ward,
        category,
        mediaType: input.mediaType,
        year: Math.min(2035, Math.max(2015, Math.round(input.year))),
        solvedDate,
        solvedDuration,
        beforeImage: beforeImage || afterImage,
        afterImage,
        summary,
        createdAt: serverTimestamp(),
      });
    },
    [isOfficer]
  );

  const removeArchiveMedia = useCallback(
    async (caseId: string, isBuiltIn: boolean) => {
      if (!isOfficer) {
        throw new Error("Only the authorized Officer can remove archive media.");
      }
      const activeDb = requireDb();
      if (isBuiltIn) {
        await setDoc(doc(activeDb, "archive_hidden", caseId), {
          hidden: true,
          hiddenAt: serverTimestamp(),
        });
      } else {
        await deleteDoc(doc(activeDb, "archive_media", caseId));
      }
    },
    [isOfficer]
  );

  const restoreBuiltInArchive = useCallback(
    async (caseId: string) => {
      if (!isOfficer) {
        throw new Error("Only the authorized Officer can restore archive media.");
      }
      const activeDb = requireDb();
      await deleteDoc(doc(activeDb, "archive_hidden", caseId));
    },
    [isOfficer]
  );

  return (
    <AuthContext.Provider
      value={{
        user,
        profile,
        isOfficer,
        loadingAuth,
        complaints,
        officerUpdates,
        customArchiveCases,
        hiddenBuiltInArchiveIds,
        syncWarning,
        isLoginModalOpen,
        loginModalRole,
        openLoginModal,
        setIsLoginModalOpen,
        isComplaintModalOpen,
        setIsComplaintModalOpen,
        defaultComplaintCity,
        setDefaultComplaintCity,
        signInWithGmail,
        saveCitizenDetails,
        sendPhoneOtp,
        verifyPhoneOtp,
        resetOtpFlow,
        otpSentTo,
        pendingName,
        logout,
        submitComplaint,
        markComplaintResolved,
        deleteComplaint,
        publishOfficerUpdate,
        deleteOfficerUpdate,
        addArchiveMedia,
        removeArchiveMedia,
        restoreBuiltInArchive,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error("useAuth must be used inside AuthProvider");
  }
  return ctx;
}
