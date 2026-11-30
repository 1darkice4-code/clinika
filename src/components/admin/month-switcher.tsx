import Link from "next/link";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { monthLabel, shiftMonth } from "@/domain/finance/period";

export function MonthSwitcher({
  month,
  basePath,
  params = {}
}: {
  month: string;
  basePath: string;
  params?: Record<string, string | undefined>;
}) {
  const href = (value: string) => {
    const query = new URLSearchParams({
      ...Object.fromEntries(Object.entries(params).filter(([, v]) => v)),
      month: value
    } as Record<string, string>);
    return `${basePath}?${query}`;
  };
  const linkClass =
    "inline-flex h-9 w-9 items-center justify-center rounded-md border bg-card hover:bg-muted";
  return (
    <div className="inline-flex items-center gap-2">
      <Link href={href(shiftMonth(month, -1))} className={linkClass} aria-label="Предыдущий месяц">
        <ChevronLeft className="h-4 w-4" />
      </Link>
      <span className="min-w-36 text-center text-sm font-medium capitalize">
        {monthLabel(month)}
      </span>
      <Link href={href(shiftMonth(month, 1))} className={linkClass} aria-label="Следующий месяц">
        <ChevronRight className="h-4 w-4" />
      </Link>
    </div>
  );
}
