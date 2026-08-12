import { redirect } from "next/navigation";
import Link from "next/link";
import { Bot, ArrowRight, Sparkles, RefreshCw, Heart } from "lucide-react";
import { createClient } from "@/lib/supabase/server";

/**
 * Landing screen. Signed-in users are sent straight to /chat.
 */
export default async function Landing() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (user) redirect("/chat");

  const features = [
    { icon: Heart, title: "Actually remembers", desc: "Brings up the stuff you told it days ago." },
    { icon: RefreshCw, title: "Texts like a human", desc: "Short, warm, chaotic — no AI speak." },
    { icon: Sparkles, title: "Checks in first", desc: "Messages you before you have to." },
  ];

  return (
    <div className="flex min-h-[100dvh] flex-col bg-gradient-to-b from-[#faf5ff] to-[#f2f2f7] px-6 py-10 font-sans">
      <div className="mx-auto flex w-full max-w-sm flex-1 flex-col items-center justify-center text-center">
        <div className="flex h-20 w-20 items-center justify-center rounded-3xl bg-gradient-to-br from-violet-500 to-fuchsia-500 text-white shadow-lg shadow-fuchsia-200">
          <Bot size={40} />
        </div>
        <h1 className="mt-6 text-3xl font-bold text-gray-900">Aura</h1>
        <p className="mt-2 text-[15px] leading-relaxed text-gray-500">
          Your proactive AI companion that remembers you and texts like a real
          friend.
        </p>

        <div className="mt-8 w-full space-y-3">
          {features.map((f, i) => (
            <div key={i} className="flex items-center gap-3 rounded-2xl border border-white/60 bg-white/70 p-3 text-left shadow-sm backdrop-blur">
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-violet-500/10 text-violet-600">
                <f.icon size={18} />
              </div>
              <div>
                <p className="text-[14px] font-semibold text-gray-800">{f.title}</p>
                <p className="text-[12px] text-gray-500">{f.desc}</p>
              </div>
            </div>
          ))}
        </div>

        <Link
          href="/login"
          className="mt-8 flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-br from-violet-500 to-fuchsia-500 py-3.5 text-[16px] font-semibold text-white shadow-lg shadow-fuchsia-200 transition active:scale-[0.99]"
        >
          Start Your Journey
          <ArrowRight size={18} />
        </Link>
        <p className="mt-4 text-[11px] text-gray-400">
          Free to start · Messages vanish after 2 days
        </p>
      </div>
    </div>
  );
}