import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import Onboarding from "@/components/Onboarding";

/**
 * Onboarding. Requires an authenticated user; already-onboarded users skip it.
 */
export default async function OnboardingPage() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) redirect("/login");

  const { data: profile } = await supabase
    .from("profiles")
    .select("onboarded")
    .eq("id", user.id)
    .maybeSingle();

  if (profile?.onboarded) redirect("/chat");

  return <Onboarding />;
}