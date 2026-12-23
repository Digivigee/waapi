import type { Metadata } from "next";
import { DocsShell } from "@/components/docs/docs-shell";

export const metadata: Metadata = {
  title: {
    default: "Documentation — RAASUITE API",
    template: "%s | RAASUITE API",
  },
  description:
    "Step-by-step setup guides, WhatsApp Business Cloud API integration, troubleshooting, and REST API reference for RAASUITE API.",
};

export default function DocsLayout({ children }: { children: React.ReactNode }) {
  return <DocsShell>{children}</DocsShell>;
}
