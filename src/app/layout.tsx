import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import { ClubTransitionProvider } from "@/components/clubs/ClubTransitionProvider";
import { AppShell } from "@/components/shell/AppShell";
import { AnalyticsGatewayProvider } from "@/state/AnalyticsGatewayProvider";
import { AppStateProvider } from "@/state/AppStateProvider";
import { AuthProvider } from "@/state/AuthProvider";
import { CheckInGatewayProvider } from "@/state/CheckInGatewayProvider";
import { ClubGatewayProvider } from "@/state/ClubGatewayProvider";
import { GatewayCacheProvider } from "@/state/GatewayCacheProvider";
import { NotificationGatewayProvider } from "@/state/NotificationGatewayProvider";
import { UiProvider } from "@/state/UiProvider";
import "./globals.css";

export const metadata: Metadata = {
  title: "Monster GymRats",
  description: "Check in every can, collect every Flavor, and out-drink your Club.",
  manifest: "/manifest.webmanifest",
  icons: {
    icon: [
      { url: "/icon.svg", type: "image/svg+xml" },
      { url: "/icons/icon-192.png", sizes: "192x192" },
    ],
    apple: [{ url: "/icons/apple-touch-icon.png", sizes: "180x180" }],
  },
  appleWebApp: { capable: true, title: "Monster Rats", statusBarStyle: "black-translucent" },
};

export const viewport: Viewport = {
  themeColor: "#0A0B0E",
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};

export default function RootLayout({ children }: { readonly children: ReactNode }) {
  return (
    <html lang="en">
      <body>
        <AppStateProvider>
          <AuthProvider>
            <GatewayCacheProvider>
              <CheckInGatewayProvider>
                <AnalyticsGatewayProvider>
                  <ClubGatewayProvider>
                    <NotificationGatewayProvider>
                      <UiProvider>
                        <ClubTransitionProvider>
                          <AppShell>{children}</AppShell>
                        </ClubTransitionProvider>
                      </UiProvider>
                    </NotificationGatewayProvider>
                  </ClubGatewayProvider>
                </AnalyticsGatewayProvider>
              </CheckInGatewayProvider>
            </GatewayCacheProvider>
          </AuthProvider>
        </AppStateProvider>
      </body>
    </html>
  );
}
