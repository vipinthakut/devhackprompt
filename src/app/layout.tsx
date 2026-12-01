import type { Metadata } from "next";
import "./globals.css";
import "./paper-closure.css";
import { AuthProvider } from "@/context/AuthContext";
import { SiteFooter } from "@/components/SiteFooter";

export const metadata: Metadata = {
  title: "Paper-Closure Detector | GroundTruth",
  description:
    "Resolution quality intelligence detecting civic complaints closed on paper within 30 days across Madhya Pradesh wards.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" suppressHydrationWarning>
      <body>
        <AuthProvider>
          {children}
          <SiteFooter />
        </AuthProvider>
      </body>
    </html>
  );
}
