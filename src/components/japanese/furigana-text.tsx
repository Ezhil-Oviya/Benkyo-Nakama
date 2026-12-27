"use client";

import React, { useEffect, useState } from "react";
import { useApp } from "@/components/providers/app-provider";
import type { FuriganaSegment } from "@/types/domain";

interface FuriganaTextProps {
  text: string;
  segments?: FuriganaSegment[] | null;
  className?: string;
  /** Override global preference: true forces ON, false forces OFF, undefined follows global */
  overrideShow?: boolean;
  /** @deprecated use overrideShow={true} */
  forceShow?: boolean;
  /** If true, fetches server morphological furigana automatically when readings are missing */
  autoAnalyze?: boolean;
}

const KANJI_TEST = /[\u4E00-\u9FFF\u3400-\u4DBF]/;
const analysisCache = new Map<string, FuriganaSegment[]>();

function hasValidKanjiReadings(text: string, segs: FuriganaSegment[] | null | undefined): boolean {
  if (!segs || segs.length === 0) return false;
  if (!KANJI_TEST.test(text)) return true;
  return segs.some((s) => Boolean(s.reading && s.isKanji));
}

export function FuriganaText({
  text,
  segments,
  className = "",
  overrideShow,
  forceShow = false,
  autoAnalyze = false,
}: FuriganaTextProps) {
  const { furiganaEnabled } = useApp();
  const shouldShow =
    overrideShow !== undefined ? overrideShow : forceShow ? true : furiganaEnabled;

  const initialSegs = hasValidKanjiReadings(text, segments)
    ? segments!
    : hasValidKanjiReadings(text, analysisCache.get(text))
      ? analysisCache.get(text)!
      : segments ?? null;

  const [resolvedSegments, setResolvedSegments] = useState<FuriganaSegment[] | null>(initialSegs);

  useEffect(() => {
    // Prefer incoming segments if they actually include kanji readings
    if (hasValidKanjiReadings(text, segments)) {
      setResolvedSegments(segments!);
      return;
    }

    const cached = analysisCache.get(text);
    if (hasValidKanjiReadings(text, cached)) {
      setResolvedSegments(cached!);
      return;
    }

    // Fetch real morphological furigana whenever kanji exists without readings
    if (!shouldShow || !autoAnalyze || !KANJI_TEST.test(text)) {
      return;
    }
    if (typeof navigator !== "undefined" && !navigator.onLine) {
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
        if (!cancelled && data?.segments && hasValidKanjiReadings(text, data.segments)) {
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
