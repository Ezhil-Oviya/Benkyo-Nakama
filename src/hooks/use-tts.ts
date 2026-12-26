"use client";

import { useCallback, useRef, useState } from "react";
import { useApp } from "@/components/providers/app-provider";

export function useTTS() {
  const { user, integrations } = useApp();
  const [speakingId, setSpeakingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);

  const stop = useCallback(() => {
    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current = null;
    }
    if (typeof window !== "undefined" && "speechSynthesis" in window) {
      window.speechSynthesis.cancel();
    }
    setSpeakingId(null);
  }, []);

  const speak = useCallback(
    async (text: string, id = "default") => {
      stop();
      setError(null);
      if (!text.trim()) return;

      const speed = user?.preferences.speakingSpeed ?? 1.0;
      const voiceName = user?.preferences.voiceName || "";

      setSpeakingId(id);

      // Prefer server TTS when configured
      if (integrations?.tts.serverConfigured) {
        try {
          const res = await fetch("/api/speech/synthesize", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ text, speed, voice: voiceName || undefined }),
          });
          if (res.ok) {
            const blob = await res.blob();
            const url = URL.createObjectURL(blob);
            const audio = new Audio(url);
            audioRef.current = audio;
            audio.onended = () => {
              URL.revokeObjectURL(url);
              setSpeakingId(null);
            };
            audio.onerror = () => {
              URL.revokeObjectURL(url);
              setSpeakingId(null);
              setError("Could not play synthesized audio.");
            };
            await audio.play();
            return;
          }
        } catch {
          // fall through to browser synthesis
        }
      }

      // Browser Speech Synthesis fallback (Japanese voice)
      if (typeof window !== "undefined" && "speechSynthesis" in window) {
        const utterance = new SpeechSynthesisUtterance(text);
        utterance.lang = "ja-JP";
        utterance.rate = Math.min(1.5, Math.max(0.6, speed));
        const voices = window.speechSynthesis.getVoices();
        const chosen =
          (voiceName && voices.find((v) => v.name === voiceName)) ||
          voices.find((v) => v.lang.startsWith("ja")) ||
          null;
        if (chosen) utterance.voice = chosen;
        utterance.onend = () => setSpeakingId(null);
        utterance.onerror = () => {
          setSpeakingId(null);
          setError("Browser speech playback failed. Check device audio settings.");
        };
        window.speechSynthesis.speak(utterance);
      } else {
        setSpeakingId(null);
        setError("Speech synthesis is not supported in this browser.");
      }
    },
    [integrations?.tts.serverConfigured, stop, user?.preferences.speakingSpeed, user?.preferences.voiceName]
  );

  return { speak, stop, speakingId, error };
}
