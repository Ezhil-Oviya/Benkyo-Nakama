"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useApp } from "@/components/providers/app-provider";
import { detectLanguage } from "@/lib/japanese/language-detect";
import type { DetectedLanguage } from "@/types/domain";

interface SpeechRecognitionInstance {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  onresult: ((event: SpeechRecognitionEventLike) => void) | null;
  onerror: ((event: { error: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

interface SpeechRecognitionEventLike {
  resultIndex: number;
  results: ArrayLike<{
    isFinal: boolean;
    0: { transcript: string };
  }>;
}

type SpeechHint = "auto" | "ja-JP" | "en-US" | "ta-IN";

export function useVoiceRecorder() {
  const { integrations } = useApp();
  const [isRecording, setIsRecording] = useState(false);
  const [isTranscribing, setIsTranscribing] = useState(false);
  const [durationSeconds, setDurationSeconds] = useState(0);
  const [transcript, setTranscript] = useState("");
  const [interimTranscript, setInterimTranscript] = useState("");
  const [detectedLanguage, setDetectedLanguage] = useState<DetectedLanguage>("ja");
  const [error, setError] = useState<string | null>(null);
  const [audioLevel, setAudioLevel] = useState(0);
  const [speechHint, setSpeechHint] = useState<SpeechHint>("auto");

  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const streamRef = useRef<MediaStream | null>(null);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const rafRef = useRef<number | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const recognitionRef = useRef<SpeechRecognitionInstance | null>(null);
  const useServerSTT = Boolean(integrations?.stt.serverConfigured);

  const cleanupMedia = useCallback(() => {
    if (timerRef.current) {
      clearInterval(timerRef.current);
      timerRef.current = null;
    }
    if (rafRef.current) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (audioCtxRef.current) {
      audioCtxRef.current.close().catch(() => undefined);
      audioCtxRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    setAudioLevel(0);
  }, []);

  const startRecording = useCallback(async () => {
    setError(null);
    setTranscript("");
    setInterimTranscript("");
    setDurationSeconds(0);

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = stream;

      // Real-time voice activity visualizer
      const AudioCtx =
        window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      const ctx = new AudioCtx();
      audioCtxRef.current = ctx;
      const source = ctx.createMediaStreamSource(stream);
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 256;
      source.connect(analyser);
      const dataArray = new Uint8Array(analyser.frequencyBinCount);

      const tick = () => {
        analyser.getByteFrequencyData(dataArray);
        const avg = dataArray.reduce((a, b) => a + b, 0) / dataArray.length;
        setAudioLevel(Math.min(1, avg / 70));
        rafRef.current = requestAnimationFrame(tick);
      };
      tick();

      // Start duration timer
      timerRef.current = setInterval(() => {
        setDurationSeconds((s) => s + 1);
      }, 1000);

      // Server STT path (supports true auto language detection for ja/en/ta + mixed!)
      if (useServerSTT && typeof MediaRecorder !== "undefined") {
        chunksRef.current = [];
        const recorder = new MediaRecorder(stream);
        mediaRecorderRef.current = recorder;
        recorder.ondataavailable = (e) => {
          if (e.data.size > 0) chunksRef.current.push(e.data);
        };
        recorder.onstop = async () => {
          const blob = new Blob(chunksRef.current, { type: recorder.mimeType || "audio/webm" });
          cleanupMedia();
          if (blob.size < 400) {
            setError("Recording was too short. Please try speaking again.");
            return;
          }
          setIsTranscribing(true);
          try {
            const fd = new FormData();
            fd.append("audio", blob, "utterance.webm");
            const res = await fetch("/api/speech/transcribe", {
              method: "POST",
              body: fd,
            });
            const data = (await res.json()) as {
              transcript?: string;
              detectedLanguage?: DetectedLanguage;
              error?: string;
            };
            if (!res.ok) {
              throw new Error(data.error || "Transcription failed.");
            }
            const text = (data.transcript || "").trim();
            setTranscript(text);
            setDetectedLanguage(data.detectedLanguage || detectLanguage(text));
          } catch (err) {
            setError(err instanceof Error ? err.message : "Speech recognition failed.");
          } finally {
            setIsTranscribing(false);
          }
        };
        recorder.start();
        setIsRecording(true);
        return;
      }

      // Browser Web Speech API fallback
      const w = window as unknown as {
        SpeechRecognition?: new () => SpeechRecognitionInstance;
        webkitSpeechRecognition?: new () => SpeechRecognitionInstance;
      };
      const SpeechRec = w.SpeechRecognition || w.webkitSpeechRecognition;
      if (!SpeechRec) {
        cleanupMedia();
        setError(
          "Your browser does not support built-in speech recognition. Please configure a server STT API key (OpenAI, Deepgram, or Gemini) in .env.local or type your message."
        );
        return;
      }

      const recognition = new SpeechRec();
      recognition.continuous = true;
      recognition.interimResults = true;
      recognition.lang = speechHint === "auto" ? "ja-JP" : speechHint;

      let finalText = "";
      recognition.onresult = (event) => {
        let interim = "";
        for (let i = event.resultIndex; i < event.results.length; i++) {
          const chunk = event.results[i][0].transcript;
          if (event.results[i].isFinal) {
            finalText += chunk;
          } else {
            interim += chunk;
          }
        }
        const combined = (finalText + interim).trim();
        setTranscript(finalText.trim());
        setInterimTranscript(interim.trim());
        if (combined) {
          setDetectedLanguage(detectLanguage(combined));
        }
      };

      recognition.onerror = (ev) => {
        if (ev.error === "not-allowed") {
          setError("Microphone permission denied. Please enable microphone access in browser settings.");
        } else if (ev.error !== "aborted" && ev.error !== "no-speech") {
          setError(`Speech recognition issue (${ev.error}). You can retry or type your utterance.`);
        }
      };

      recognition.onend = () => {
        setIsRecording(false);
        setInterimTranscript("");
        cleanupMedia();
      };

      recognitionRef.current = recognition;
      recognition.start();
      setIsRecording(true);
    } catch (err) {
      cleanupMedia();
      if (err instanceof DOMException && err.name === "NotAllowedError") {
        setError("Microphone permission was denied. Allow microphone access and try again.");
      } else if (err instanceof DOMException && err.name === "NotFoundError") {
        setError("No microphone detected on this device.");
      } else {
        setError("Could not start recording. Check your microphone and try again.");
      }
    }
  }, [cleanupMedia, speechHint, useServerSTT]);

  const stopRecording = useCallback(() => {
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== "inactive") {
      mediaRecorderRef.current.stop();
      setIsRecording(false);
      return;
    }
    if (recognitionRef.current) {
      recognitionRef.current.stop();
      recognitionRef.current = null;
    }
    setIsRecording(false);
    cleanupMedia();
  }, [cleanupMedia]);

  const discard = useCallback(() => {
    stopRecording();
    setTranscript("");
    setInterimTranscript("");
    setDurationSeconds(0);
    setError(null);
  }, [stopRecording]);

  useEffect(() => {
    return () => {
      if (recognitionRef.current) {
        recognitionRef.current.stop();
      }
      if (mediaRecorderRef.current && mediaRecorderRef.current.state !== "inactive") {
        mediaRecorderRef.current.stop();
      }
      cleanupMedia();
    };
  }, [cleanupMedia]);

  return {
    isRecording,
    isTranscribing,
    durationSeconds,
    transcript,
    setTranscript,
    interimTranscript,
    detectedLanguage,
    error,
    setError,
    audioLevel,
    speechHint,
    setSpeechHint,
    useServerSTT,
    startRecording,
    stopRecording,
    discard,
  };
}
