import type { AuditEvent } from "@/entities/document";
import { Card, CardHeader } from "@/shared/ui/card";
import { Skeleton } from "@/shared/ui/skeleton";
import { AuditTrail } from "./audit-trail";

export function ActivityCard({ events }: { events: AuditEvent[] | undefined }) {
  return (
    <Card>
      <CardHeader title="Activity" description="Audit trail, oldest first" />
      {events ? (
        events.length ? (
          <AuditTrail events={events} />
        ) : (
          <p className="px-5 py-6 text-sm text-slate-500">No activity yet.</p>
        )
      ) : (
        <div className="space-y-4 p-5">
          {Array.from({ length: 3 }).map((_, i) => (
            <div key={i} className="flex gap-3">
              <Skeleton className="size-7 rounded-full" />
              <div className="flex-1 space-y-1.5">
                <Skeleton className="h-3.5 w-1/2" />
                <Skeleton className="h-3 w-1/3" />
              </div>
            </div>
          ))}
        </div>
      )}
    </Card>
  );
}
