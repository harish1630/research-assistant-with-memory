import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "ANALYZER — Add and push your limits",
  description: "ANALYZER — Add and push your limits. Explore ideas, sources, and research.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className="h-full antialiased">
      <body className="min-h-full flex flex-col">{children}</body>
    </html>
  );
}
