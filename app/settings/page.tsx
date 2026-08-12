import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import Settings from "@/components/Settings";

/**
 * Aura settings — protected. Unauthenticated visitors are sent to /login.
 */
export default async function SettingsPage() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect("/login");
  }

  return <Settings />;
}
