import { requireAdmin } from "@/lib/staff";
import { createClient } from "@/lib/supabase";
import { FlagToggle, SettingForm } from "../controls";

export default async function AdminSettings() {
  await requireAdmin("/admin/installningar");
  const supabase = await createClient();
  const [flags, settings] = await Promise.all([
    supabase.from("feature_flags").select("key,enabled,description").order("key"),
    supabase.from("app_settings").select("key,value,description").order("key"),
  ]);
  return (
    <div className="grid items-start gap-6 md:grid-cols-2">
      <section className="panel space-y-4">
        <h2 className="text-lg font-bold">Funktioner</h2>
        {((flags.data ?? []) as { key: string; enabled: boolean; description: string }[]).map((flag) => <FlagToggle key={flag.key} flag={flag} />)}
      </section>
      <section className="panel space-y-6">
        <h2 className="text-lg font-bold">Gränser</h2>
        {((settings.data ?? []) as { key: string; value: number; description: string }[]).map((setting) => <SettingForm key={setting.key} setting={setting} />)}
      </section>
    </div>
  );
}
