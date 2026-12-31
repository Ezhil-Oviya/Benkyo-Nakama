"use client";

import React, { useCallback, useEffect, useState } from "react";
import { ChevronLeft, ChevronRight, RotateCcw, Shuffle } from "lucide-react";

export interface FlashcardDeckProps<T> {
  items: T[];
  getKey: (item: T) => string;
  renderFront: (item: T) => React.ReactNode;
  renderBack: (item: T) => React.ReactNode;
  renderActions?: (item: T, helpers: { next: () => void; flipped: boolean }) => React.ReactNode;
  emptyMessage?: string;
}

export function FlashcardDeck<T>({
  items,
  getKey,
  renderFront,
  renderBack,
  renderActions,
  emptyMessage = "No cards match your current filter.",
}: FlashcardDeckProps<T>) {
  const [order, setOrder] = useState<string[]>(() => items.map(getKey));
  const [index, setIndex] = useState(0);
  const [flipped, setFlipped] = useState(false);

  // Sync order when items list changes (filters/search/add)
  useEffect(() => {
    const newKeys = items.map(getKey);
    const keySet = new Set(newKeys);
    setOrder((prev) => {
      const kept = prev.filter((k) => keySet.has(k));
      const added = newKeys.filter((k) => !kept.includes(k));
      return [...kept, ...added];
    });
    setIndex((prev) => (newKeys.length === 0 ? 0 : Math.min(prev, newKeys.length - 1)));
    setFlipped(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [items.map(getKey).join("|")]);

  const itemMap = new Map(items.map((item) => [getKey(item), item]));
  const orderedItems = order
    .map((k) => itemMap.get(k))
    .filter((v): v is T => v !== undefined);

  const total = orderedItems.length;
  const safeIndex = total === 0 ? 0 : Math.min(index, total - 1);
  const current = total > 0 ? orderedItems[safeIndex] : null;

  const goPrev = useCallback(() => {
    if (total <= 1) return;
    setFlipped(false);
    setIndex((i) => (i - 1 + total) % total);
  }, [total]);

  const goNext = useCallback(() => {
    if (total <= 1) return;
    setFlipped(false);
    setIndex((i) => (i + 1) % total);
  }, [total]);

  const shuffle = () => {
    const copy = [...order];
    for (let i = copy.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [copy[i], copy[j]] = [copy[j], copy[i]];
    }
    setOrder(copy);
    setIndex(0);
    setFlipped(false);
  };

  const resetOrder = () => {
    setOrder(items.map(getKey));
    setIndex(0);
    setFlipped(false);
  };

  // Keyboard shortcuts (Space to flip, Left/Right to navigate)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;
      if (e.code === "Space") {
        e.preventDefault();
        setFlipped((f) => !f);
      } else if (e.key === "ArrowRight") {
        e.preventDefault();
        goNext();
      } else if (e.key === "ArrowLeft") {
        e.preventDefault();
        goPrev();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [goNext, goPrev]);

  if (!current) {
    return (
      <div className="surface-card p-10 text-center text-sm text-ink-muted">
        {emptyMessage}
      </div>
    );
  }

  const pct = total > 0 ? Math.round(((safeIndex + 1) / total) * 100) : 0;

  return (
    <div className="max-w-xl mx-auto space-y-4">
      {/* Progress & Deck Controls */}
      <div className="space-y-2">
        <div className="flex items-center justify-between text-xs text-ink-secondary">
          <span className="font-medium">
            Card {safeIndex + 1} of {total}
          </span>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={shuffle}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-surface border border-line text-[11px] font-medium hover:bg-warm cursor-pointer"
            >
              <Shuffle className="w-3.5 h-3.5 text-accent" />
              Shuffle
            </button>
            <button
              type="button"
              onClick={resetOrder}
              title="Reset deck order"
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-surface border border-line text-[11px] font-medium hover:bg-warm cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5 text-ink-muted" />
              Reset
            </button>
          </div>
        </div>
        <div className="h-1.5 w-full rounded-full bg-lavender/70 overflow-hidden">
          <div
            className="h-full rounded-full bg-accent transition-all duration-300"
            style={{ width: `${pct}%` }}
          />
        </div>
      </div>

      {/* 3D Flip Card */}
      <div className="flashcard-perspective">
        <div
          role="button"
          tabIndex={0}
          aria-label={flipped ? "Showing answer. Tap to flip back to prompt." : "Tap to reveal answer."}
          onClick={(e) => {
            // Don't flip if user clicked an interactive control inside the card
            const target = e.target as HTMLElement;
            if (target.closest("button, a, input")) return;
            setFlipped((f) => !f);
          }}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              setFlipped((f) => !f);
            }
          }}
          className={`flashcard-inner cursor-pointer select-none ${flipped ? "is-flipped" : ""}`}
        >
          {/* Front Face */}
          <div className="flashcard-face surface-card p-6 sm:p-8 flex flex-col justify-between">
            <div className="flex-1 flex flex-col items-center justify-center text-center gap-3">
              {renderFront(current)}
            </div>
            <p className="text-[11px] text-ink-muted text-center pt-3">
              Tap card or press Space to reveal answer
            </p>
          </div>

          {/* Back Face */}
          <div className="flashcard-face flashcard-back surface-lavender p-6 sm:p-8 flex flex-col justify-between overflow-y-auto">
            <div className="flex-1 flex flex-col items-center justify-center text-center gap-3">
              {renderBack(current)}
            </div>
            <p className="text-[11px] text-ink-muted text-center pt-3">
              Tap card to flip back
            </p>
          </div>
        </div>
      </div>

      {/* Action Buttons Slot (e.g., Known / Needs Revision / Details) */}
      {renderActions && (
        <div className="flex flex-wrap items-center justify-center gap-2">
          {renderActions(current, { next: goNext, flipped })}
        </div>
      )}

      {/* Prev / Flip / Next Navigation */}
      <div className="flex items-center justify-between gap-3 pt-1">
        <button
          type="button"
          onClick={goPrev}
          disabled={total <= 1}
          className="inline-flex items-center justify-center gap-1.5 min-h-11 px-4 rounded-xl bg-surface border border-line text-xs font-medium text-ink disabled:opacity-40 hover:bg-warm cursor-pointer"
        >
          <ChevronLeft className="w-4 h-4" />
          Prev
        </button>

        <button
          type="button"
          onClick={() => setFlipped((f) => !f)}
          className="flex-1 max-w-[180px] min-h-11 px-4 rounded-xl bg-accent text-accent-contrast text-xs font-medium hover:bg-accent-hover cursor-pointer"
        >
          {flipped ? "Show prompt" : "Flip card"}
        </button>

        <button
          type="button"
          onClick={goNext}
          disabled={total <= 1}
          className="inline-flex items-center justify-center gap-1.5 min-h-11 px-4 rounded-xl bg-surface border border-line text-xs font-medium text-ink disabled:opacity-40 hover:bg-warm cursor-pointer"
        >
          Next
          <ChevronRight className="w-4 h-4" />
        </button>
      </div>
    </div>
  );
}
