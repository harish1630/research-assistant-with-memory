"use client";

import Link from "next/link";
import { useSyncExternalStore } from "react";
import { createClient } from "@/lib/supabase/client";

export default function Home() {
  const authError = useSyncExternalStore(
    () => () => {},
    () =>
      new URLSearchParams(window.location.search).get("error") === "auth"
        ? "Google sign-in could not be completed. Check the Google provider and callback URL in Supabase, then try again."
        : "",
    () => ""
  );

  const handleGoogleLogin = async () => {
    const supabase = createClient();

    const { error } = await supabase.auth.signInWithOAuth({
      provider: "google",
      options: {
        redirectTo: `${window.location.origin}/auth/callback`,
      },
    });

    if (error) {
      alert(error.message);
    }
  };

  return (
    <main className="welcome-page">
      <div className="page-glow page-glow-one" aria-hidden="true" />
      <div className="page-glow page-glow-two" aria-hidden="true" />

      <header className="topbar">
        <Link className="brand" href="/" aria-label="Research Assistant home">
          <span className="brand-mark" aria-hidden="true">
            <svg viewBox="0 0 32 32" fill="none">
              <path d="M7 24.5V8h4.2l9.6 11.5V8H25v16.5h-4.1L11.2 13v11.5H7Z" fill="currentColor" />
              <circle cx="25" cy="7" r="3" fill="#FFB45E" />
            </svg>
          </span>
          <span>morrow<span className="brand-period">.</span></span>
        </Link>
        <div className="topbar-note"><span className="status-dot" /> Your ideas, in good company</div>
        <div className="topbar-tag">RESEARCH, REIMAGINED</div>
      </header>

      <section className="welcome-content" aria-label="Welcome to Morrow">
        <div className="intro-column">
          <div className="eyebrow"><span className="sparkle">✳</span> A clearer way to explore</div>
          <h1>Big questions.<br /><span>Bright ideas.</span></h1>
          <p className="intro-copy">Meet your new research space. Follow a question, find the sources, and turn what you learn into something worth sharing.</p>

          <div className="feature-list" aria-label="Research Assistant features">
            <div className="feature-item"><span className="feature-icon feature-icon-lilac">⌕</span><span><b>Find your focus</b><small>Bring your sources together</small></span></div>
            <div className="feature-item"><span className="feature-icon feature-icon-peach">✦</span><span><b>Make connections</b><small>Explore ideas with AI</small></span></div>
            <div className="feature-item"><span className="feature-icon feature-icon-mint">↗</span><span><b>Keep it grounded</b><small>Answers tied to your research</small></span></div>
          </div>

          <div className="color-note"><span className="note-swatch"><span /><span /><span /></span><span>One curious mind can go a long way.</span><span className="note-star">✳</span></div>
        </div>

        <div className="login-column">
          <div className="login-card">
            <div className="card-topline"><span className="card-kicker">YOUR NEXT CHAPTER</span><span className="card-spark">✳</span></div>
            <h2>Come on in.</h2>
            <p className="card-copy">Sign in to pick up where curiosity takes you.</p>

            {authError && (
              <p role="alert" className="mt-4 rounded-lg bg-red-50 p-3 text-sm text-red-700">
                {authError}
              </p>
            )}

            <button onClick={handleGoogleLogin} className="google-button">
              <svg className="google-mark" viewBox="0 0 48 48" aria-hidden="true">
                <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5Z" />
                <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.9c-.58 2.96-2.26 5.48-4.76 7.18l7.73 6C44.37 38.06 46.98 31.94 46.98 24.55Z" />
                <path fill="#FBBC05" d="M10.53 28.59A14.4 14.4 0 0 1 9.75 24c0-1.59.27-3.13.76-4.59l-7.98-6.19A23.9 23.9 0 0 0 0 24c0 3.87.93 7.53 2.56 10.78l7.97-6.19Z" />
                <path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.9-5.8l-7.73-6c-2.14 1.45-4.88 2.3-8.17 2.3-6.26 0-11.57-4.22-13.46-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48Z" />
              </svg>
              Continue with Google
              <span className="button-arrow" aria-hidden="true">↗</span>
            </button>

            <div className="divider"><span /> <small>YOUR SPACE, YOUR PACE</small> <span /></div>

            <div className="workspace-preview">
              <div className="preview-head"><span className="preview-icon">✎</span><span><b>A fresh page</b><small>Ready when you are</small></span><span className="preview-menu">•••</span></div>
              <div className="preview-lines"><i /><i /><i /></div>
              <div className="preview-tags"><span>Ideas</span><span>Sources</span><span>Notes</span></div>
            </div>

            <p className="secure-note"><svg viewBox="0 0 16 16" fill="none" aria-hidden="true"><path d="M4.5 6.5V4.75a3.5 3.5 0 0 1 7 0V6.5m-8.25 0h9.5v7h-9.5v-7Z" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" /></svg> Private by design <span>·</span> Secure sign-in</p>
          </div>
          <div className="card-decoration decoration-orange" aria-hidden="true">✳</div>
          <div className="card-decoration decoration-lilac" aria-hidden="true">✦</div>
        </div>
      </section>

      <footer className="page-footer"><span>MADE FOR THE QUESTIONS THAT MATTER</span><span className="footer-center"><i /> Start anywhere. Go somewhere.</span><span>© MORROW RESEARCH</span></footer>
    </main>
  );
}
