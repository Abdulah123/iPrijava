import { displayDepartmentNameBs } from '../lib/i18nBs';
import type { Department, Ticket } from '../types/iprijava';

interface StatCardItem {
  label: string;
  value: number;
  detail: string;
}

export function AnalyticsSummary({
  stats,
  tickets,
  departments,
  title = 'Department Breakdown',
  locale = 'en',
}: {
  stats: StatCardItem[];
  tickets: Ticket[];
  departments: Department[];
  title?: string;
  locale?: 'en' | 'bs';
}) {
  const total = tickets.length || 1;

  // Group by department name so multi-hotel global analytics aggregate cleanly across properties
  const groupedByName = new Map<
    string,
    { name: string; ids: Set<number>; tickets: Ticket[] }
  >();

  for (const dept of departments) {
    const existing = groupedByName.get(dept.name);
    if (existing) {
      existing.ids.add(dept.id);
    } else {
      groupedByName.set(dept.name, {
        name: dept.name,
        ids: new Set([dept.id]),
        tickets: [],
      });
    }
  }

  for (const ticket of tickets) {
    if (ticket.department_id === null) continue;
    for (const group of groupedByName.values()) {
      if (group.ids.has(ticket.department_id)) {
        group.tickets.push(ticket);
        break;
      }
    }
  }

  const deptCounts = Array.from(groupedByName.values())
    .map((group) => ({
      name: group.name,
      total: group.tickets.length,
      open: group.tickets.filter((t) => t.status === 'open').length,
      inProgress: group.tickets.filter((t) => t.status === 'in_progress').length,
      closed: group.tickets.filter((t) => t.status === 'closed').length,
    }))
    .filter((item) => item.total > 0 || groupedByName.size <= 6);

  return (
    <div className="space-y-6">
      {stats.length > 0 && (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          {stats.map((s) => (
            <div key={s.label} className="bg-white border border-slate-200 rounded-xl p-5">
              <p className="text-xs font-medium text-slate-500">{s.label}</p>
              <p className="font-display text-3xl font-semibold text-slate-900 tabular-nums mt-2">
                {s.value}
              </p>
              <p className="text-xs text-slate-500 mt-1">{s.detail}</p>
            </div>
          ))}
        </div>
      )}

      <div className="bg-white border border-slate-200 rounded-xl p-5">
        <div className="flex items-center justify-between mb-4">
          <h2 className="font-display text-base font-semibold text-slate-900">{title}</h2>
          <span className="text-xs text-slate-500 font-mono tabular-nums">
            {locale === 'bs'
              ? `Ukupno naloga: ${tickets.length}`
              : `${tickets.length} total tickets`}
          </span>
        </div>

        {deptCounts.length === 0 ? (
          <p className="text-sm text-slate-500">
            {locale === 'bs'
              ? 'Još nema zabilježenih radnih naloga.'
              : 'No ticket volume recorded yet.'}
          </p>
        ) : (
          <div className="space-y-3.5">
            {deptCounts.map(({ name, total: count, open, inProgress, closed }) => {
              const pct = Math.round((count / total) * 100);
              return (
                <div key={name} className="space-y-1.5">
                  <div className="flex items-center justify-between text-xs gap-4">
                    <div className="font-medium text-slate-900">
                      {locale === 'bs' ? displayDepartmentNameBs(name) : name}
                    </div>
                    <div className="text-slate-600 font-mono tabular-nums">
                      <span>{open} {locale === 'bs' ? 'otvoreno' : 'Open'}</span>
                      <span className="text-slate-300 mx-1.5" aria-hidden="true">·</span>
                      <span>{inProgress} {locale === 'bs' ? 'u toku' : 'In Progress'}</span>
                      <span className="text-slate-300 mx-1.5" aria-hidden="true">·</span>
                      <span>{closed} {locale === 'bs' ? 'završeno' : 'Closed'}</span>
                      <span className="text-slate-300 mx-1.5" aria-hidden="true">/</span>
                      <span className="font-semibold text-slate-900">{count}</span>
                    </div>
                  </div>
                  <div className="h-2 bg-slate-100 rounded-full overflow-hidden">
                    <div
                      className="h-full bg-teal-900 rounded-full transition-all"
                      style={{ width: `${Math.max(count > 0 ? 4 : 0, pct)}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
