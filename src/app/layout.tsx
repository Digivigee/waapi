import type { Metadata, Viewport } from "next";
import { NextIntlClientProvider } from "next-intl";
import { getLocale, getMessages, getTranslations } from "next-intl/server";
import { Inter, Poppins, JetBrains_Mono } from "next/font/google";
import Script from "next/script";
import "./globals.css";
import { ThemeProvider } from "@/hooks/use-theme";
import { ThemedToaster } from "@/components/themed-toaster";
import { PwaRegistrar } from "@/components/pwa-registrar";
import {
  DEFAULT_MODE,
  DEFAULT_THEME,
  MODE_STORAGE_KEY,
  MODES,
  STORAGE_KEY,
  THEME_IDS,
} from "@/lib/themes";

const inter = Inter({
  variable: "--font-inter",
  subsets: ["latin"],
  display: "swap",
});

const poppins = Poppins({
  variable: "--font-poppins",
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
  display: "swap",
});

const jetbrainsMono = JetBrains_Mono({
  variable: "--font-jetbrains-mono",
  subsets: ["latin"],
  display: "swap",
});

const LOGO_OG_URL =
  "https://res.cloudinary.com/fo84jlyd/image/upload/f_auto,q_auto:best/v1790627553/digivigee/digivigee_logo.png";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("Metadata");
  const description =
    t("description") ||
    "Smart Messaging. Seamless Automation. Enterprise WhatsApp Business API Platform by DIGIVIGEE.";
  return {
    ...baseMetadata,
    description,
    openGraph: {
      title: "RAASUITE API — WhatsApp Business API Platform by DIGIVIGEE",
      description,
      siteName: "RAASUITE API",
      url: "https://waba.digivigee.com",
      type: "website",
      images: [
        {
          url: LOGO_OG_URL,
          alt: "RAASUITE API by DIGIVIGEE",
        },
      ],
    },
    twitter: {
      card: "summary_large_image",
      title: "RAASUITE API — WhatsApp Business API Platform by DIGIVIGEE",
      description,
      images: [LOGO_OG_URL],
    },
  };
}

const baseMetadata: Metadata = {
  metadataBase: new URL("https://waba.digivigee.com"),
  title: {
    default: "RAASUITE API — WhatsApp Business API Platform by DIGIVIGEE",
    template: "%s — RAASUITE API",
  },
  description:
    "Smart Messaging. Seamless Automation. Enterprise WhatsApp Business API Platform by DIGIVIGEE.",
  robots: {
    index: false,
    follow: false,
  },
  icons: {
    icon: [
      { url: "/favicon.ico" },
      { url: "/favicon-16x16.png", sizes: "16x16", type: "image/png" },
      { url: "/favicon-32x32.png", sizes: "32x32", type: "image/png" },
      { url: "/favicon-48x48.png", sizes: "48x48", type: "image/png" },
    ],
    apple: [
      { url: "/apple-touch-icon.png", sizes: "180x180", type: "image/png" },
    ],
  },
  manifest: "/site.webmanifest",
  formatDetection: {
    email: false,
    address: false,
    telephone: false,
  },
};

export const viewport: Viewport = {
  themeColor: "#002667",
  colorScheme: "dark light",
};

// Inline boot script — runs before React hydrates so saved accent and mode
// apply before first paint with zero FOUC.
const THEME_BOOT_SCRIPT = `
(function(){
  var d = document.documentElement;
  try {
    var THEME_KEY = ${JSON.stringify(STORAGE_KEY)};
    var THEME_DEFAULT = ${JSON.stringify(DEFAULT_THEME)};
    var THEMES = ${JSON.stringify(THEME_IDS)};
    var savedTheme = localStorage.getItem(THEME_KEY);
    d.dataset.theme = THEMES.indexOf(savedTheme) !== -1 ? savedTheme : THEME_DEFAULT;

    var MODE_KEY = ${JSON.stringify(MODE_STORAGE_KEY)};
    var MODE_DEFAULT = ${JSON.stringify(DEFAULT_MODE)};
    var MODES = ${JSON.stringify(MODES)};
    var savedMode = localStorage.getItem(MODE_KEY);
    var resolvedMode = MODES.indexOf(savedMode) !== -1 ? savedMode : MODE_DEFAULT;
    d.dataset.mode = resolvedMode;
    if (resolvedMode === 'dark') {
      d.classList.add('dark');
    } else {
      d.classList.remove('dark');
    }
  } catch (_e) {
    d.dataset.theme = ${JSON.stringify(DEFAULT_THEME)};
    d.dataset.mode = ${JSON.stringify(DEFAULT_MODE)};
  }
})();
`;

export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const locale = await getLocale();
  const messages = await getMessages();

  return (
    <html
      lang={locale}
      data-theme={DEFAULT_THEME}
      data-mode={DEFAULT_MODE}
      className={`${inter.variable} ${poppins.variable} ${jetbrainsMono.variable} h-full antialiased`}
      suppressHydrationWarning
    >
      <head>
        <Script
          id="theme-boot"
          strategy="beforeInteractive"
          dangerouslySetInnerHTML={{ __html: THEME_BOOT_SCRIPT }}
        />
      </head>
      <body className="min-h-full bg-background text-foreground font-sans">
        <NextIntlClientProvider messages={messages} locale={locale}>
          <ThemeProvider>
            {children}
            <ThemedToaster />
            <PwaRegistrar />
          </ThemeProvider>
        </NextIntlClientProvider>
      </body>
    </html>
  );
}
