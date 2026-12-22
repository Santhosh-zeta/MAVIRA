import type { Metadata, Viewport } from "next";
import "./globals.css";
import { ToastProvider } from "@/components/ui";
import { themeScript } from "@/components/app/theme";

export const metadata: Metadata = {
  title: { default: "MAVIRA — AI vendor risk intelligence", template: "%s · MAVIRA" },
  description:
    "Find out which of your vendors use AI, how strong the public evidence is, and what it means for your risk. Evidence-grounded, deterministic, audit-ready.",
};

export const viewport: Viewport = {
  themeColor: [{ media: "(prefers-color-scheme: light)", color: "#f6f7f9" }, { media: "(prefers-color-scheme: dark)", color: "#0a0f17" }],
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeScript }} />
      </head>
      <body>
        <ToastProvider>{children}</ToastProvider>
      </body>
    </html>
  );
}
