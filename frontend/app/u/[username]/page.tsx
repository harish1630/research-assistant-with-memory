import Link from "next/link";
import { notFound } from "next/navigation";
import AnalyzerMark from "@/components/analyzer-mark";
import { createClient } from "@/lib/supabase/server";

export const instant = false;

export default async function PublicProfilePage({ params }: { params: Promise<{ username: string }> }) {
  const { username } = await params;
  const supabase = await createClient();
  const { data: profile, error } = await supabase
    .from("public_profiles")
    .select("username, display_name")
    .eq("username", username.toLowerCase())
    .eq("is_public", true)
    .maybeSingle();

  if (error || !profile) notFound();
  const initials = profile.display_name.split(/\s+/).filter(Boolean).slice(0, 2).map((part: string) => part[0]?.toUpperCase()).join("") || "A";

  return (
    <main className="public-profile-page">
      <header className="public-profile-header">
        <Link href="/" className="public-profile-brand"><AnalyzerMark className="size-10 rounded-lg" /><span>ANALYZER</span></Link>
        <span className="public-profile-tag">PUBLIC PROFILE</span>
      </header>
      <section className="public-profile-card">
        <div className="public-profile-avatar">{initials}</div>
        <p className="public-profile-kicker">ANALYZER RESEARCHER</p>
        <h1>{profile.display_name}</h1>
        <p className="public-profile-handle">@{profile.username}</p>
        <div className="public-profile-divider" />
        <p className="public-profile-note">Add and push your limits.</p>
        <p className="public-profile-footnote">This profile is shared by its owner. Private sources, projects, and research history are not shown here.</p>
      </section>
    </main>
  );
}
