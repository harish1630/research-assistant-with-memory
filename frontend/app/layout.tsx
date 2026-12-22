import type { Metadata } from "next";
import "./globals.css";
import ScrollDownButton from "@/components/scroll-down-button";

export const metadata: Metadata = {
  title: "ANALYZER — Add and push your limits",
  description: "ANALYZER — Add and push your limits. Explore ideas, sources, and research.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className="h-full antialiased">
      <body className="min-h-full flex flex-col">
        {children}
        <ScrollDownButton />
      </body>
    </html>
  );
}
