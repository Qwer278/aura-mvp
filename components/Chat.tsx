"use client";

import { useRef, useEffect, useState, FormEvent } from "react";
import { useChat } from "@ai-sdk/react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { Send, Bot, User, LogOut, Settings as SettingsIcon } from "lucide-react";
import { createClient } from "@/lib/supabase/browser";
import { diamondStore } from "@/lib/diamondStore";
import { moodStore, useMood } from "@/lib/moodStore";
import DiamondBadge from "./DiamondBadge";
import DiamondTopUpModal from "./DiamondTopUpModal";

const MESSAGE_RETENTION_MS = 2 * 24 * 60 * 60 * 1000;

function toUIMessage(row: { id: string; role: string; content: string }) {
  return {
    id: row.id,
    role: (row.role === "assistant" ? "assistant" : "user") as "user" | "assistant",
    parts: [{ type: "text" as const, text: row.content }],
  };
}

async function refreshDiamondBalance() {
  try {
    const res = await fetch("/api/diamonds");
    const d = await res.json();
    if (typeof d.balance === "number") {
      diamondStore.set({ balance: d.balance, streak: d.streak ?? null });
    }
  } catch {
    /* ignore */
  }
}

/** EPIC 3 — pull Aura's latest mood so the header badge stays live. */
async function refreshMood() {
  try {
    const res = await fetch("/api/companion");
    const d = await res.json();
    if (typeof d.current_mood === "string") {
      moodStore.set({ mood: d.current_mood });
    }
  } catch {
    /* ignore */
  }
}

/**
 * Aura chat UI.
 * - EPIC 1: user→right (blue), AI→left (gray); sticky 2-day retention banner.
 * - EPIC 2: history loads only retained messages from Supabase.
 * - EPIC 5: diamond balance updates in real time via the shared store.
 */
export default function Chat() {
  const { messages, setMessages, sendMessage, status, error } = useChat({
    onError: (err) => {
      const e = err as { status?: number; message?: string };
      if (e.status === 402 || /diamond|balance|402|insufficient/i.test(e.message || "")) {
        setTopUpOpen(true);
      }
    },
    // The server streams Aura's chosen mood back as a `data-mood` part in the
    // same response — updating the badge here means no extra fetch and no race
    // with the DB write.
    onData: (dataPart) => {
      if (dataPart.type === "data-mood" && typeof dataPart.data === "string") {
        moodStore.set({ mood: dataPart.data });
      }
    },
  });
  const [input, setInput] = useState("");
  const [topUpOpen, setTopUpOpen] = useState(false);
  const [companionName, setCompanionName] = useState("Aura");
  const scrollRef = useRef<HTMLDivElement>(null);
  const router = useRouter();
  const { mood } = useMood();

  const isStreaming = status === "submitted" || status === "streaming";
  const isErrored = status === "error";

  // Companion name + Aura's current mood (EPIC 3), from Supabase.
  useEffect(() => {
    fetch("/api/companion")
      .then((r) => r.json())
      .then((d) => {
        if (d?.name) setCompanionName(d.name);
        if (typeof d.current_mood === "string") {
          moodStore.set({ mood: d.current_mood });
        }
      })
      .catch(() => {});
  }, []);

  // Refresh the diamond balance and mood on mount and after each reply.
  useEffect(() => {
    refreshDiamondBalance();
    refreshMood();
  }, []);
  // Messages are always hydrated from Supabase so expired cached messages can
  // never reappear after the two-day retention window.
  useEffect(() => {
    let cancelled = false;
    (async () => {
      const supabase = createClient();
      const {
        data: { user },
      } = await supabase.auth.getUser();
      if (!user || cancelled) return;

      const twoDaysAgo = new Date(Date.now() - MESSAGE_RETENTION_MS).toISOString();
      const { data, error: historyError } = await supabase
        .from("messages")
        .select("id, role, content")
        .eq("user_id", user.id)
        .gt("created_at", twoDaysAgo)
        .order("created_at", { ascending: true });

      if (historyError) {
        console.error("[chat] history fetch failed:", historyError.message);
        return;
      }
      if (cancelled) return;

      setMessages(
        (data ?? []).map((row) =>
          toUIMessage({
            id: String(row.id),
            role: String(row.role),
            content: String(row.content),
          })
        )
      );
    })();
    return () => {
      cancelled = true;
    };
  }, [setMessages]);

  // A send deducts diamonds before the response starts. Refresh after every
  // terminal state so the header and open shop reflect it without a reload.
  useEffect(() => {
    if (status === "ready" || status === "error") {
      refreshDiamondBalance();
      refreshMood();
    }
  }, [status]);

  useEffect(() => {
    scrollRef.current?.scrollTo({
      top: scrollRef.current.scrollHeight,
      behavior: "smooth",
    });
  }, [messages, isStreaming]);

  function onSubmit(e: FormEvent) {
    e.preventDefault();
    const text = input.trim();
    if (!text || isStreaming) return;
    setInput("");
    void sendMessage({ text });
  }

  async function signOut() {
    const supabase = createClient();
    await supabase.auth.signOut();
    router.push("/login");
    router.refresh();
  }

  return (
    <div className="flex h-[100dvh] flex-col bg-[#f2f2f7] font-sans">
      <header className="flex items-center gap-3 border-b border-black/5 bg-white/80 px-4 py-3 backdrop-blur">
        <div className="flex h-9 w-9 items-center justify-center rounded-full bg-gradient-to-br from-violet-500 to-fuchsia-500 text-white">
          <Bot size={20} />
        </div>
        <div className="flex-1">
          <h1 className="text-[17px] font-semibold leading-tight text-gray-900">
            {companionName}
          </h1>
          <p className="text-[12px] leading-tight text-gray-500">
            {isStreaming ? (
              "typing…"
            ) : (
              <span className="inline-flex items-center gap-1 rounded-full bg-fuchsia-500/10 px-2 py-0.5 font-medium text-fuchsia-700">
                Mood: {mood ?? "Happy 😊"}
              </span>
            )}
          </p>
        </div>
        <DiamondBadge onTopUp={() => setTopUpOpen(true)} />
        <Link
          href="/settings"
          aria-label="Settings"
          className="flex h-9 w-9 items-center justify-center rounded-full text-gray-400 transition hover:bg-black/5 hover:text-gray-600"
        >
          <SettingsIcon size={18} />
        </Link>
        <button
          onClick={signOut}
          aria-label="Sign out"
          className="flex h-9 w-9 items-center justify-center rounded-full text-gray-400 transition hover:bg-black/5 hover:text-gray-600"
        >
          <LogOut size={18} />
        </button>
      </header>

      {/* EPIC 1 — sticky retention banner */}
      <div className="sticky top-0 z-10 bg-amber-100/90 px-4 py-1.5 text-center text-[12px] font-medium text-amber-800 backdrop-blur">
        🔒 Messages disappear automatically after 2 days.
      </div>

      <div ref={scrollRef} className="flex-1 space-y-3 overflow-y-auto px-4 py-4">
        {messages.length === 0 && (
          <div className="mt-10 text-center">
            <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-full bg-gradient-to-br from-violet-500 to-fuchsia-500 text-white">
              <Bot size={32} />
            </div>
            <p className="mt-4 text-[15px] font-medium text-gray-800">
              Hey, I&apos;m {companionName}.
            </p>
            <p className="mt-1 text-[13px] text-gray-500">
              Tell me what&apos;s on your mind. I&apos;ll remember.
            </p>
          </div>
        )}

        {messages.map((m) => {
          const isUser = m.role === "user";
          const text = extractText(m);
          if (!text) return null;
          return (
            <div
              key={m.id}
              className={`flex ${isUser ? "justify-end" : "justify-start"}`}
            >
              <div
                className={`max-w-[78%] whitespace-pre-wrap rounded-2xl px-3.5 py-2 text-[15px] leading-snug shadow-sm ${
                  isUser
                    ? "rounded-br-md bg-[#0b93f6] text-white"
                    : "rounded-bl-md bg-[#e9e9eb] text-gray-900"
                }`}
              >
                {isUser ? (
                  <span className="inline-flex items-start gap-1.5">
                    <User size={13} className="mt-1 shrink-0 opacity-80" />
                    {text}
                  </span>
                ) : (
                  text
                )}
              </div>
            </div>
          );
        })}

        {isStreaming && (
          <div className="flex justify-start">
            <div className="flex items-center gap-1.5 rounded-2xl rounded-bl-md bg-[#e9e9eb] px-4 py-3 shadow-sm">
              {[0, 150, 300].map((delay) => (
                <span
                  key={delay}
                  className="h-2 w-2 animate-bounce rounded-full bg-gray-400"
                  style={{ animationDelay: `${delay}ms` }}
                />
              ))}
            </div>
          </div>
        )}
      </div>

      {isErrored && (
        <div className="px-4 pb-1 text-center text-[12px] text-red-500">
          {error?.message ?? "Something went wrong"}
        </div>
      )}

      <form
        onSubmit={onSubmit}
        className="flex items-end gap-2 border-t border-black/5 bg-white px-3 py-3"
      >
        <textarea
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder={`Message ${companionName}…`}
          rows={1}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey) {
              e.preventDefault();
              onSubmit(e as unknown as FormEvent);
            }
          }}
          className="max-h-32 min-h-[40px] flex-1 resize-none rounded-full border border-black/10 bg-[#f2f2f7] px-4 py-2.5 text-[15px] text-gray-900 outline-none placeholder:text-gray-400 focus:border-[#0b93f6]/50"
        />
        <button
          type="submit"
          disabled={isStreaming || !input.trim()}
          aria-label="Send"
          className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[#0b93f6] text-white transition enabled:active:scale-95 disabled:opacity-40"
        >
          <Send size={18} className="ml-0.5" />
        </button>
      </form>

      {topUpOpen && <DiamondTopUpModal onClose={() => setTopUpOpen(false)} />}
    </div>
  );
}

function extractText(m: {
  role: string;
  content?: string;
  parts?: Array<{ type?: string; text?: string }>;
}): string {
  if (typeof m.content === "string" && m.content) return m.content;
  if (Array.isArray(m.parts)) {
    return m.parts
      .map((p) => (p.type === "text" ? p.text ?? "" : ""))
      .join("")
      .trim();
  }
  return "";
}