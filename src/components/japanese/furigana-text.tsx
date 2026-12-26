"use client";

import React, { useEffect, useState } from "react";
import { useApp } from "@/components/providers/app-provider";
import type { FuriganaSegment } from "@/types/domain";

interface FuriganaTextProps {
  text: string;
  segments?: FuriganaSegment[] | null;
  className?: string;
  forceShow?: boolean;
  /** If true, fetches server morphological furigana automatically when segments are missing */
  autoAnalyze?: boolean;
}

const analysisCache = new Map<string, FuriganaSegment[]>();

export function FuriganaText({
  text,
  segments,
  className = "",
  forceShow = false,
  autoAnalyze = false,
}: FuriganaTextProps) {
  const { furiganaEnabled } = useApp();
  const shouldShow = forceShow || furiganaEnabled;
  const [resolvedSegments, setResolvedSegments] = useState<FuriganaSegment[] | null>(
    segments ?? analysisCache.get(text) ?? null
  );

  useEffect(() => {
    if (segments && segments.length > 0) {
      setResolvedSegments(segments);
      return;
    }
    if (!shouldShow || !autoAnalyze || !/[\u4E00-\u9FFF]/.test(text) || !navigator.onLine) {
      return;
    }
    const cached = analysisCache.get(text);
    if (cached) {
      setResolvedSegments(cached);
      return;
    }
    let cancelled = false;
    fetch("/api/japanese/analyze", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ text }),
    })
      .then((r) => (r.ok ? r.json() : null))
      .then((data: { segments?: FuriganaSegment[] } | null) => {
        if (!cancelled && data?.segments) {
          analysisCache.set(text, data.segments);
          setResolvedSegments(data.segments);
        }
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [text, segments, shouldShow, autoAnalyze]);

  if (!shouldShow || !resolvedSegments || resolvedSegments.length === 0) {
    return <span className={`jp-text-plain ${className}`}>{text}</span>;
  }

  return (
    <span className={`jp-text ${className}`}>
      {resolvedSegments.map((seg, idx) =>
        seg.reading && seg.isKanji ? (
          <ruby key={idx}>
            {seg.text}
            <rp>（</rp>
            <rt>{seg.reading}</rt>
            <rp>）</rp>
          </ruby>
        ) : (
          <React.Fragment key={idx}>{seg.text}</React.Fragment>
        )
      )}
    </span>
  );
}
