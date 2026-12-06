import type { Metadata } from "next";
import EventsList from "@/components/EventsList";
import { Page } from "@/components/ui";

export const metadata: Metadata = { title: "Dashboard | Basil & Brass Events" };

export default function Dashboard() {
  return (
    <Page className="pt-12">
      <EventsList />
    </Page>
  );
}
