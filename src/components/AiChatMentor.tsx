"use client";

import React, { useEffect, useRef, useState } from "react";
import Image from "next/image";
import { useLocale, useTranslations } from "next-intl";
import { StudentProfile } from "./Navbar";
import { 
  Bot, 
  Send, 
  User, 
  Sparkles, 
  HelpCircle, 
  MessageSquare,
  Globe,
  Briefcase,
  Award
} from "lucide-react";
import { AiFormattedText } from "./AiFormattedText";
import { readSseData } from "@/lib/sseData";
import { AnimatePresence, m as Motion } from "framer-motion";
import { AppNote } from "@/components/AppNote";
import { Button } from "@/components/ui/Button";

interface AiChatMentorProps {
  activeProfile: StudentProfile | null;
}

interface Message {
  id: string;
  sender: "user" | "ai";
  text: string;
  /** Canned guidance served while no AI provider is reachable. */
  offline?: boolean;
  /** Request failed (rate limit, signed out…) — rendered as a notice. */
  error?: boolean;
}

export function AiChatMentor({ activeProfile }: AiChatMentorProps) {
  const t = useTranslations("ai");
  const locale = useLocale();
  const [messages, setMessages] = useState<Message[]>([]);
  const welcome: Message = {
    id: "welcome",
    sender: "ai",
    text: activeProfile?.name ? t("chatWelcomeNamed", { name: activeProfile.name }) : t("chatWelcome"),
  };

  const [useProfile, setUseProfile] = useState(false);
  const [contextFrom,resetContext]=useState(0);
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  const [streamText, setStreamText] = useState("");
  const requestRef = useRef<AbortController | null>(null);
  useEffect(() => () => requestRef.current?.abort(), []);


  const samplePrompts = [
    t("chatPrompt1"),
    t("chatPrompt2"),
    t("chatPrompt3"),
    t("chatPrompt4"),
  ];

  const handleSend = async (textToSend?: string) => {
    const query = textToSend || input;
    if (!query.trim() || requestRef.current) return;
    const controller = new AbortController();
    requestRef.current = controller;

    const userMsg: Message = {
      id: crypto.randomUUID(),
      sender: "user",
      text: query,
    };

    setMessages((prev) => [...prev, userMsg]);
    if (!textToSend) setInput("");
    setLoading(true);
    setStreamText("");

    try {
      const res = await fetch("/api/ai/chat", {
        method: "POST",
        signal: controller.signal,
        headers: { "Content-Type": "application/json", Accept: "text/event-stream" },
        body: JSON.stringify({
          message: query,
          profileId: activeProfile?.id, useProfile,
          uiLocale: locale,
          chatHistory: messages.slice(contextFrom).filter((message) => !message.error && !message.offline).slice(-4).map((m) => ({ sender: m.sender, text: m.text })),
        }),
      });

      if (res.ok && res.body && res.headers.get("content-type")?.includes("text/event-stream")) {
        let final: { reply: string; offline?: boolean } | undefined;
        for await (const chunk of readSseData(res.body)) {
          const event = JSON.parse(chunk) as { type: string; text?: string; reply?: string; offline?: boolean };
          if (event.type === "delta" && typeof event.text === "string") setStreamText((value) => value + event.text);
          if (event.type === "reset") setStreamText("");
          if (event.type === "done" && typeof event.reply === "string") final = { reply: event.reply, offline: event.offline };
          if (event.type === "error") throw new Error("Chat stream failed");
        }
        if (!final) throw new Error("Chat stream ended early");
        const { reply, offline } = final;
        setMessages((prev) => [...prev, { id: crypto.randomUUID(), sender: "ai", text: reply, offline }]);
        return;
      }

      const data = await res.json().catch(() => ({}));
      if (res.ok && data.reply) {
        setMessages((prev) => [
          ...prev,
          {
            id: crypto.randomUUID(),
            sender: "ai",
            text: data.reply,
            offline: Boolean(data.offline),
          },
        ]);
      } else {
        // Previously a 401/429 left the chat silently stuck with no answer.
        const text =
          res.status === 429
            ? t("chatRateLimit", { seconds: data.retryAfter ?? 60 })
            : res.status === 401
            ? t("chatSignIn")
            : t("chatError");
        setMessages((prev) => [
          ...prev,
          { id: crypto.randomUUID(), sender: "ai", text, error: true },
        ]);
      }
    } catch {
      if (controller.signal.aborted) return;
      setMessages((prev) => [
        ...prev,
        {
          id: crypto.randomUUID(),
          sender: "ai",
          text: t("chatNetworkError"),
        },
      ]);
    } finally {
      requestRef.current = null;
      if (!controller.signal.aborted) {
        setStreamText("");
        setLoading(false);
      }
    }
  };

  return (
    <div className="bg-white dark:bg-slate-900 rounded-overlay border border-slate-200 dark:border-slate-700 shadow-xs overflow-hidden flex flex-col h-[700px]">
      {/* Chat Header */}
      <div className="sb-brand-hero text-white p-4 flex items-center justify-between">
        <div className="flex items-center gap-3">
          <div className="p-2 bg-indigo-500/20 rounded-surface border border-indigo-400/30">
            <Image src="/scholly-front.webp" alt="" width={30} height={34} className="h-8 w-auto object-contain" />
          </div>
          <div>
            {/* h2 — the hosting hub already renders the screen's <h1>. */}
            <h2 className="font-bold text-base flex items-center gap-2">
              {t("chatCounselorTitle")}
              <span className="px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-300 border border-emerald-400/30 text-xs font-semibold">
                {t("chatOnline")}
              </span>
            </h2>
            <p className="text-sm text-slate-300">
              {t("chatPersonalized", { name: activeProfile?.name ?? "", major: activeProfile?.targetMajor ?? "" })}
            </p>
          </div>
        </div>
      </div>

      {/* Messages Scroll View */}
      <div className="flex-1 p-4 overflow-y-auto space-y-4 bg-slate-50 dark:bg-slate-800/50">
        <AnimatePresence initial={false}>
        {[welcome, ...messages].map((m) => (
          <Motion.div
            key={m.id}
            layout="position"
            initial={{ opacity: 0, y: 12, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            transition={{ type: "spring", stiffness: 380, damping: 30 }}
            className={`flex gap-3 max-w-3xl ${m.sender === "user" ? "ml-auto flex-row-reverse" : ""}`}
          >
            <div
              className={`h-8 w-8 rounded-full flex items-center justify-center text-xs font-bold shrink-0 ${
                m.sender === "user"
                  ? "bg-indigo-600 text-white"
                  : "bg-slate-900 text-amber-300"
              }`}
            >
              {m.sender === "user" ? <User className="h-4 w-4" /> : <Image src="/scholly-front.webp" alt="" width={25} height={28} className="h-7 w-auto object-contain" />}
            </div>

            <div
              className={`min-w-0 p-4 rounded-overlay text-xs sm:text-sm leading-relaxed ${
                m.sender === "user"
                  ? "whitespace-pre-wrap bg-indigo-600 text-white rounded-tr-none shadow-xs"
                  : m.error
                  ? "bg-rose-50 text-rose-700 rounded-tl-none border border-rose-200"
                  : "bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-100 rounded-tl-none border border-slate-200 dark:border-slate-700 shadow-xs"
              }`}
            >
              {m.offline && (
                <span className="mb-2 inline-flex items-center gap-1 rounded-full border border-amber-200 bg-amber-50 px-2 py-0.5 text-xs font-bold text-amber-700">
                  {t("chatOfflineBadge")}
                </span>
              )}
              {m.sender === "ai" && !m.error ? <AiFormattedText text={m.text} /> : m.text}
            </div>
          </Motion.div>
        ))}
        </AnimatePresence>
        {streamText && <p className="max-w-3xl whitespace-pre-wrap rounded-overlay bg-white p-4 text-sm text-slate-800 dark:bg-slate-900 dark:text-slate-100">{streamText}</p>}


        {loading && !streamText && (
          <Motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            className="flex gap-3 items-center text-xs text-slate-500"
            role="status"
            aria-live="polite"
          >
            <Bot className="h-5 w-5 text-indigo-600" />
            <span className="inline-flex gap-1" aria-label={t("chatTypingAria")}>
              {[0, 1, 2].map((i) => (
                <Motion.span
                  key={i}
                  className="h-1.5 w-1.5 rounded-full bg-indigo-500"
                  animate={{ y: [0, -4, 0], opacity: [0.4, 1, 0.4] }}
                  transition={{ duration: 0.9, repeat: Infinity, delay: i * 0.15 }}
                />
              ))}
            </span>
          </Motion.div>
        )}
      </div>

      {/* Prompt Suggestions */}
      <div className="flex flex-wrap gap-2 border-t border-slate-100 bg-white dark:bg-slate-900 p-3">
        {samplePrompts.map((prompt, i) => (
          <Button variant="unstyled"
            key={i}
            onClick={() => handleSend(prompt)}
            className="min-h-11 max-w-full rounded-full border border-slate-200 dark:border-slate-700 bg-slate-100 px-3 py-2 text-left text-xs text-slate-600 dark:text-slate-300 transition-colors hover:border-indigo-200 hover:bg-indigo-50 hover:text-indigo-700"
          >
            💡 {prompt}
          </Button>
        ))}
      </div>

      {activeProfile && <label className="flex gap-2 px-4 py-2 text-sm items-center"><input type="checkbox" checked={useProfile} onChange={e=>{setUseProfile(e.target.checked);resetContext(messages.length)}} disabled={loading}/>{locale==="uz"?"Javobda profilimdan foydalanish":locale==="ru"?"Учитывать мой профиль":"Use my profile in answers"}</label>}
      {/* Input Box */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          handleSend();
        }}
        className="p-3 bg-white dark:bg-slate-900 border-t border-slate-200 dark:border-slate-700 flex items-center gap-2"
      >
        <input
          type="text"
          placeholder={t("inputPlaceholder")}
          value={input}
          onChange={(e) => setInput(e.target.value)}
          className="flex-1 px-4 py-2.5 text-sm sm:text-sm border border-slate-200 dark:border-slate-700 rounded-surface focus:ring-2 focus:ring-indigo-500 focus:outline-none"
        />
        <Button variant="unstyled"
          type="submit"
          disabled={loading || !input.trim()}
          className="px-4 py-2.5 bg-indigo-600 hover:bg-indigo-700 text-white font-bold rounded-surface text-xs flex items-center gap-1.5 shadow-xs transition-colors disabled:opacity-50"
        >
          <Send className="h-4 w-4" />
          {t("send")}
        </Button>
      </form>

      {/*
        AI disclosure — still before any reply is trusted, but as a quiet line
        under the composer instead of an amber strip above the conversation.
      */}
      <AppNote kind="ai" variant="inline" compact className="px-3 pb-2.5 text-center" />
    </div>
  );
}
