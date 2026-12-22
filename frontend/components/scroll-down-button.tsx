"use client";

import { useEffect, useState } from "react";

export default function ScrollDownButton() {
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    const updateVisibility = () => {
      const root = document.documentElement;
      const remaining = root.scrollHeight - window.innerHeight - window.scrollY;
      setVisible(root.scrollHeight > window.innerHeight + 80 && remaining > 80);
    };

    updateVisibility();
    window.addEventListener("scroll", updateVisibility, { passive: true });
    window.addEventListener("resize", updateVisibility);

    const observer = new ResizeObserver(updateVisibility);
    observer.observe(document.documentElement);
    if (document.body) observer.observe(document.body);

    return () => {
      window.removeEventListener("scroll", updateVisibility);
      window.removeEventListener("resize", updateVisibility);
      observer.disconnect();
    };
  }, []);

  if (!visible) return null;

  const scrollToBottom = () => {
    const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    window.scrollTo({
      top: document.documentElement.scrollHeight,
      behavior: reducedMotion ? "auto" : "smooth",
    });
  };

  return (
    <button
      type="button"
      className="scroll-down-button"
      onClick={scrollToBottom}
      aria-label="Scroll down to the bottom of the page"
      title="Scroll down"
    >
      <svg viewBox="0 0 24 24" aria-hidden="true" fill="none">
        <path d="M12 4v15m0 0 6-6m-6 6-6-6" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    </button>
  );
}
