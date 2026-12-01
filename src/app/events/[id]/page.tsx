import { Suspense } from "react";
import EventDetail from "@/components/EventDetail";
import { Page, Skeleton } from "@/components/ui";

export default function EventPage() {
  return (
    <Page>
    <Suspense fallback={<div className="space-y-4"><Skeleton className="h-10 w-72" /><Skeleton className="h-40" /><Skeleton className="h-64" /></div>}>
      <EventDetail />
    </Suspense>
    </Page>
  );
}
