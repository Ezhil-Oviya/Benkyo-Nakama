import Link from "next/link";
import { WifiOff } from "lucide-react";

export default function OfflinePage() {
  return (
    <div className="min-h-screen bg-app text-ink flex items-center justify-center p-6">
      <div className="surface-card max-w-md w-full p-8 text-center space-y-4">
        <div className="w-12 h-12 rounded-2xl bg-warn-bg text-warn flex items-center justify-center mx-auto">
          <WifiOff className="w-6 h-6" />
        </div>
        <h1 className="text-xl font-semibold">You are currently offline</h1>
        <p className="text-sm text-ink-secondary leading-relaxed">
          Voice recognition, AI conversations, and interview evaluations require an internet
          connection. You can still review previously saved vocabulary and kanji notes.
        </p>
        <div className="flex flex-wrap gap-2 justify-center pt-2">
          <Link
            href="/vocabulary"
            className="px-4 py-2 rounded-xl bg-lavender border border-line-lavender text-sm font-medium text-ink"
          >
            Saved Vocabulary
          </Link>
          <Link
            href="/dashboard"
            className="px-4 py-2 rounded-xl bg-surface border border-line text-sm font-medium text-ink-secondary"
          >
            Retry Home
          </Link>
        </div>
      </div>
    </div>
  );
}
