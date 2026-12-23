import type { Metadata } from "next";
import { requireStaff } from "@/lib/staff";
import { AdminTabs } from "./controls";
import { getQueue } from "./data";

export const metadata: Metadata = { title: "Admin", robots: { index: false } };

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const { admin } = await requireStaff();
  const queue = await getQueue();
  return (
    <div className="wrap pt-8 lg:pt-10">
      <h1 className="mb-5 text-3xl font-extrabold">{admin ? "Adminpanel" : "Moderatorpanel"}</h1>
      <AdminTabs admin={admin} waiting={queue.content.length + queue.reports.length + queue.appeals.length} />
      {children}
    </div>
  );
}
