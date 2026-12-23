import type { Category } from "@/lib/shared";
import { requireAdmin } from "@/lib/staff";
import { createClient } from "@/lib/supabase";
import { CategoryForm } from "../controls";

type Row = Category & { sort: number; active: boolean };

export default async function AdminCategories() {
  await requireAdmin("/admin/kategorier");
  const supabase = await createClient();
  const { data, error } = await supabase.from("categories").select("id,parent_id,slug,name,description,keywords,image,requires_license,sort,active").order("sort");
  if (error) throw new Error(error.message);
  const rows = data as Row[];
  const parents = rows.filter((r) => !r.parent_id);
  return (
    <div className="space-y-6">
      <section className="panel"><h2 className="mb-4 text-lg font-bold">Ny kategori</h2><CategoryForm category={null} parents={parents} /></section>
      <div className="space-y-3">
        {parents.map((parent) => {
          const children = rows.filter((r) => r.parent_id === parent.id);
          return (
            <details key={parent.id} className="rounded-3xl border border-line bg-surface">
              <summary className="cursor-pointer p-5 font-bold">{parent.name}{!parent.active && " (dold)"} <span className="font-normal text-muted">{children.length} underkategorier</span></summary>
              <div className="space-y-4 border-t border-line p-5">
                <CategoryForm category={parent} parents={parents} />
                {children.map((child) => (
                  <details key={child.id} className="rounded-2xl bg-page p-4">
                    <summary className="cursor-pointer font-semibold">{child.name}{!child.active && " (dold)"}</summary>
                    <div className="pt-4"><CategoryForm category={child} parents={parents} /></div>
                  </details>
                ))}
              </div>
            </details>
          );
        })}
      </div>
    </div>
  );
}
