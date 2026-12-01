"use client";

import React, { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { LoginModalRole, useAuth } from "@/context/AuthContext";
import { OFFICER_ALLOWED_PHONE } from "@/data/civicProblems";

const COUNTRY_CODES = [
  { code: "+91", label: "IN (+91)" },
  { code: "+1", label: "US (+1)" },
  { code: "+44", label: "UK (+44)" },
  { code: "+61", label: "AU (+61)" },
  { code: "+971", label: "AE (+971)" },
];

export function PhoneLoginModal({
  onSuccess,
}: {
  onSuccess?: (message: string) => void;
}) {
  const router = useRouter();
  const {
    profile,
    isLoginModalOpen,
    loginModalRole,
    setIsLoginModalOpen,
    signInWithGmail,
    saveCitizenDetails,
    sendPhoneOtp,
    verifyPhoneOtp,
    resetOtpFlow,
    otpSentTo,
  } = useAuth();

  const [roleTab, setRoleTab] = useState<LoginModalRole>("citizen");
  const [citizenMethod, setCitizenMethod] = useState<"gmail" | "otp">("gmail");
  const [name, setName] = useState("");
  const [countryCode, setCountryCode] = useState("+91");
  const [mobile, setMobile] = useState("");
  const [officerMobile, setOfficerMobile] = useState("");
  const [otp, setOtp] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [resendCooldown, setResendCooldown] = useState(0);

  useEffect(() => {
    if (isLoginModalOpen) {
      setRoleTab(loginModalRole);
      setError(null);
      setOtp("");
    }
  }, [isLoginModalOpen, loginModalRole]);

  useEffect(() => {
    if (profile) {
      setName(profile.name);
      if (profile.phoneNumber) {
        setMobile(profile.phoneNumber.replace(/^\+91/, ""));
      }
    }
  }, [profile]);

  useEffect(() => {
    if (resendCooldown <= 0) return;
    const timer = window.setTimeout(
      () => setResendCooldown((prev) => prev - 1),
      1000
    );
    return () => window.clearTimeout(timer);
  }, [resendCooldown]);

  useEffect(() => {
    if (!isLoginModalOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setError(null);
        setOtp("");
        resetOtpFlow();
        setIsLoginModalOpen(false);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [isLoginModalOpen, resetOtpFlow, setIsLoginModalOpen]);

  if (!isLoginModalOpen) return null;

  const citizenFullPhone = mobile.trim().startsWith("+")
    ? mobile.trim()
    : `${countryCode}${mobile.replace(/\D/g, "")}`;

  const officerFullPhone = officerMobile.trim().startsWith("+")
    ? officerMobile.trim()
    : `+91${officerMobile.replace(/\D/g, "")}`;

  const handleClose = () => {
    setError(null);
    setOtp("");
    resetOtpFlow();
    setIsLoginModalOpen(false);
  };

  const handleSwitchRole = (nextRole: LoginModalRole) => {
    setError(null);
    setOtp("");
    resetOtpFlow();
    setRoleTab(nextRole);
  };

  const handleGmailSignIn = async () => {
    setError(null);
    setBusy(true);
    try {
      const signed = await signInWithGmail();
      setName(signed.name);
      if (signed.phoneNumber) {
        setIsLoginModalOpen(false);
        onSuccess?.(`Welcome back, ${signed.name}!`);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Gmail sign-in failed.");
    } finally {
      setBusy(false);
    }
  };

  const handleSaveMobileAfterGmail = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      const saved = await saveCitizenDetails(name, citizenFullPhone);
      setIsLoginModalOpen(false);
      onSuccess?.(`Profile verified for ${saved.name} (${saved.phoneNumber}).`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save details.");
    } finally {
      setBusy(false);
    }
  };

  const handleSendCitizenOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      await sendPhoneOtp(name, citizenFullPhone, "pc-recaptcha-container");
      setResendCooldown(30);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to send OTP.");
    } finally {
      setBusy(false);
    }
  };

  const handleSendOfficerOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      await sendPhoneOtp(
        "Municipal Audit Officer",
        officerFullPhone,
        "pc-recaptcha-container",
        { officerOnly: true }
      );
      setResendCooldown(30);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Officer verification denied.");
    } finally {
      setBusy(false);
    }
  };

  const handleResend = async () => {
    if (resendCooldown > 0 || busy) return;
    setError(null);
    setBusy(true);
    try {
      if (roleTab === "officer") {
        await sendPhoneOtp(
          "Municipal Audit Officer",
          officerFullPhone,
          "pc-recaptcha-container",
          { officerOnly: true }
        );
      } else {
        await sendPhoneOtp(name, citizenFullPhone, "pc-recaptcha-container");
      }
      setResendCooldown(30);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to resend OTP.");
    } finally {
      setBusy(false);
    }
  };

  const handleVerifyOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      const saved = await verifyPhoneOtp(otp);
      setOtp("");
      setIsLoginModalOpen(false);
      if (roleTab === "officer" && saved.phoneNumber === OFFICER_ALLOWED_PHONE) {
        onSuccess?.("Officer OTP verified! Opening Officer Dashboard...");
        router.push("/officer");
      } else {
        onSuccess?.(`Verified ${saved.name} (${saved.phoneNumber}).`);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to verify OTP.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      className="pc-modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="Citizen and Officer Login"
      onClick={handleClose}
    >
      <div className="pc-modal" onClick={(e) => e.stopPropagation()}>
        <div className="pc-modal-head">
          <div>
            <span
              className={`pc-pill ${
                roleTab === "officer" ? "pc-pill-red" : "pc-pill-blue"
              }`}
            >
              {roleTab === "officer"
                ? "RESTRICTED OFFICER ACCESS"
                : "CITIZEN ACCOUNT LOGIN"}
            </span>
            <h3>
              {roleTab === "officer"
                ? "Officer Login (OTP Required)"
                : "User / Citizen Login"}
            </h3>
            <p>
              {roleTab === "officer"
                ? "Only the authorized Officer mobile number can receive OTP and access the Officer Dashboard."
                : "Sign in with Gmail or Mobile OTP to file civic complaints and view your reports."}
            </p>
          </div>
          <button
            type="button"
            className="pc-modal-close"
            onClick={handleClose}
            aria-label="Close login modal"
          >
            ✕
          </button>
        </div>

        {/* Dual Role Selector: First Login = User, Second Login = Officer */}
        <div className="pc-step-pills">
          <button
            type="button"
            onClick={() => handleSwitchRole("citizen")}
            className={`pc-mode-tab ${roleTab === "citizen" ? "active" : ""}`}
          >
            👤 1. User Login
          </button>
          <button
            type="button"
            onClick={() => handleSwitchRole("officer")}
            className={`pc-mode-tab ${roleTab === "officer" ? "active-officer" : ""}`}
          >
            🛡️ 2. Officer Login
          </button>
        </div>

        {error && (
          <div className="pc-error-banner" role="alert">
            {error}
          </div>
        )}

        {/* OFFICER LOGIN FLOW (ONLY +918085711318 via SMS OTP) */}
        {roleTab === "officer" ? (
          !otpSentTo ? (
            <form onSubmit={handleSendOfficerOtp} className="pc-form">
              <div className="pc-officer-lock-box">
                <strong>Strict Officer Security Gate</strong>
                <span>
                  Dashboard access is restricted exclusively to the registered
                  Officer mobile number verified via live SMS OTP. Unauthorized
                  numbers are blocked automatically.
                </span>
              </div>

              <label className="pc-field">
                <span>Authorized Officer Mobile Number (+91)</span>
                <div className="pc-phone-row">
                  <select value="+91" disabled aria-label="India country code">
                    <option value="+91">IN (+91)</option>
                  </select>
                  <input
                    type="tel"
                    required
                    autoFocus
                    inputMode="numeric"
                    maxLength={14}
                    value={officerMobile}
                    onChange={(e) => setOfficerMobile(e.target.value)}
                    placeholder="Enter 10-digit officer mobile"
                  />
                </div>
              </label>

              <button
                type="submit"
                disabled={busy}
                className="pc-btn pc-primary pc-full"
              >
                {busy ? "Verifying & Sending OTP..." : "Send Officer OTP →"}
              </button>
            </form>
          ) : (
            <form onSubmit={handleVerifyOtp} className="pc-form">
              <div className="pc-otp-meta">
                <div>
                  <strong>Officer Verification</strong>
                  <span>OTP sent to {otpSentTo}</span>
                </div>
                <button
                  type="button"
                  className="pc-link-btn"
                  onClick={() => {
                    setError(null);
                    setOtp("");
                    resetOtpFlow();
                  }}
                >
                  Change
                </button>
              </div>

              <label className="pc-field">
                <span>Enter 6-Digit Officer OTP</span>
                <input
                  type="text"
                  required
                  autoFocus
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  maxLength={6}
                  value={otp}
                  onChange={(e) => setOtp(e.target.value.replace(/\D/g, ""))}
                  placeholder="123456"
                  className="pc-otp-input"
                />
              </label>

              <button
                type="submit"
                disabled={busy || otp.length !== 6}
                className="pc-btn pc-primary pc-full"
              >
                {busy ? "Verifying Officer OTP..." : "Verify & Open Officer Dashboard"}
              </button>

              <div className="pc-resend-row">
                <span>Didn&apos;t receive the SMS?</span>
                <button
                  type="button"
                  disabled={resendCooldown > 0 || busy}
                  onClick={handleResend}
                  className="pc-link-btn"
                >
                  {resendCooldown > 0
                    ? `Resend in ${resendCooldown}s`
                    : "Resend OTP"}
                </button>
              </div>
            </form>
          )
        ) : (
          /* CITIZEN / USER LOGIN FLOW (Gmail + Mobile OR SMS OTP) */
          <>
            <div className="pc-sub-tabs">
              <button
                type="button"
                onClick={() => {
                  setError(null);
                  setCitizenMethod("gmail");
                }}
                className={citizenMethod === "gmail" ? "active" : ""}
              >
                Gmail + Mobile
              </button>
              <button
                type="button"
                onClick={() => {
                  setError(null);
                  setCitizenMethod("otp");
                }}
                className={citizenMethod === "otp" ? "active" : ""}
              >
                Mobile SMS OTP
              </button>
            </div>

            {citizenMethod === "gmail" ? (
              !profile ? (
                <div className="pc-form">
                  <button
                    type="button"
                    disabled={busy}
                    onClick={handleGmailSignIn}
                    className="pc-btn pc-google-btn pc-full"
                  >
                    <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true">
                      <path
                        fill="#4285F4"
                        d="M23.49 12.27c0-.79-.07-1.54-.2-2.27H12v4.51h6.47a5.53 5.53 0 0 1-2.4 3.63v3.02h3.88c2.27-2.09 3.54-5.17 3.54-8.89z"
                      />
                      <path
                        fill="#34A853"
                        d="M12 24c3.24 0 5.95-1.07 7.94-2.91l-3.88-3.02c-1.07.72-2.45 1.15-4.06 1.15-3.12 0-5.77-2.11-6.72-4.95H1.28v3.12A12 12 0 0 0 12 24z"
                      />
                      <path
                        fill="#FBBC05"
                        d="M5.28 14.27A7.2 7.2 0 0 1 4.9 12c0-.79.14-1.56.38-2.27V6.61H1.28A12 12 0 0 0 0 12c0 1.94.46 3.77 1.28 5.39l4-3.12z"
                      />
                      <path
                        fill="#EA4335"
                        d="M12 4.78c1.76 0 3.34.61 4.58 1.8l3.44-3.44C17.95 1.19 15.24 0 12 0A12 12 0 0 0 1.28 6.61l4 3.12c.95-2.84 3.6-4.95 6.72-4.95z"
                      />
                    </svg>
                    {busy ? "Signing in..." : "Continue with Gmail Account"}
                  </button>
                  <p className="pc-helper-center">
                    Step 1: Verify your Gmail account · Step 2: Add your mobile
                    number so your complaint details stay saved.
                  </p>
                </div>
              ) : (
                <form onSubmit={handleSaveMobileAfterGmail} className="pc-form">
                  <div className="pc-otp-meta">
                    <div>
                      <strong>Gmail Connected</strong>
                      <span>{profile.email}</span>
                    </div>
                    <span className="pc-pill">✓ VERIFIED</span>
                  </div>

                  <label className="pc-field">
                    <span>Full Name</span>
                    <input
                      type="text"
                      required
                      maxLength={120}
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      placeholder="Enter your full name"
                    />
                  </label>

                  <label className="pc-field">
                    <span>Mobile Number</span>
                    <div className="pc-phone-row">
                      <select
                        value={countryCode}
                        onChange={(e) => setCountryCode(e.target.value)}
                        aria-label="Country code"
                      >
                        {COUNTRY_CODES.map((c) => (
                          <option key={c.code} value={c.code}>
                            {c.label}
                          </option>
                        ))}
                      </select>
                      <input
                        type="tel"
                        required
                        autoFocus
                        inputMode="tel"
                        maxLength={15}
                        value={mobile}
                        onChange={(e) => setMobile(e.target.value)}
                        placeholder="9876543210"
                      />
                    </div>
                  </label>

                  <button
                    type="submit"
                    disabled={busy}
                    className="pc-btn pc-primary pc-full"
                  >
                    {busy ? "Saving..." : "Save Details & Continue →"}
                  </button>
                </form>
              )
            ) : !otpSentTo ? (
              <form onSubmit={handleSendCitizenOtp} className="pc-form">
                <label className="pc-field">
                  <span>User Name</span>
                  <input
                    type="text"
                    required
                    maxLength={120}
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="Enter your full name"
                  />
                </label>

                <label className="pc-field">
                  <span>Mobile Number</span>
                  <div className="pc-phone-row">
                    <select
                      value={countryCode}
                      onChange={(e) => setCountryCode(e.target.value)}
                      aria-label="Country code"
                    >
                      {COUNTRY_CODES.map((c) => (
                        <option key={c.code} value={c.code}>
                          {c.label}
                        </option>
                      ))}
                    </select>
                    <input
                      type="tel"
                      required
                      inputMode="tel"
                      maxLength={15}
                      value={mobile}
                      onChange={(e) => setMobile(e.target.value)}
                      placeholder="9876543210"
                    />
                  </div>
                </label>

                <button
                  type="submit"
                  disabled={busy}
                  className="pc-btn pc-primary pc-full"
                >
                  {busy ? "Sending OTP..." : "Send OTP to Mobile →"}
                </button>
              </form>
            ) : (
              <form onSubmit={handleVerifyOtp} className="pc-form">
                <div className="pc-otp-meta">
                  <div>
                    <strong>{name}</strong>
                    <span>OTP sent to {otpSentTo}</span>
                  </div>
                  <button
                    type="button"
                    className="pc-link-btn"
                    onClick={() => {
                      setError(null);
                      setOtp("");
                      resetOtpFlow();
                    }}
                  >
                    Edit number
                  </button>
                </div>

                <label className="pc-field">
                  <span>Enter 6-Digit OTP</span>
                  <input
                    type="text"
                    required
                    autoFocus
                    inputMode="numeric"
                    autoComplete="one-time-code"
                    maxLength={6}
                    value={otp}
                    onChange={(e) => setOtp(e.target.value.replace(/\D/g, ""))}
                    placeholder="123456"
                    className="pc-otp-input"
                  />
                </label>

                <button
                  type="submit"
                  disabled={busy || otp.length !== 6}
                  className="pc-btn pc-primary pc-full"
                >
                  {busy ? "Verifying OTP..." : "Verify OTP & Login"}
                </button>

                <div className="pc-resend-row">
                  <span>Didn&apos;t receive the SMS?</span>
                  <button
                    type="button"
                    disabled={resendCooldown > 0 || busy}
                    onClick={handleResend}
                    className="pc-link-btn"
                  >
                    {resendCooldown > 0
                      ? `Resend in ${resendCooldown}s`
                      : "Resend OTP"}
                  </button>
                </div>
              </form>
            )}
          </>
        )}

        <div id="pc-recaptcha-container" />
      </div>
    </div>
  );
}
