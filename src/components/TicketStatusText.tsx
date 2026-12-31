import { CheckCircle2, CircleDot, Clock } from 'lucide-react';
import type { TicketPriority, TicketStatus } from '../types/iprijava';

export function TicketStatusText({
  status,
  locale = 'en',
}: {
  status: TicketStatus;
  locale?: 'en' | 'bs';
}) {
  if (status === 'closed') {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-700 whitespace-nowrap">
        <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
        <span>{locale === 'bs' ? 'Završeno' : 'Closed'}</span>
      </span>
    );
  }
  if (status === 'in_progress') {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-medium text-amber-700 whitespace-nowrap">
        <Clock className="w-3.5 h-3.5 shrink-0" />
        <span>{locale === 'bs' ? 'U toku' : 'In Progress'}</span>
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1.5 text-xs font-medium text-red-700 whitespace-nowrap">
      <CircleDot className="w-3.5 h-3.5 shrink-0" />
      <span>{locale === 'bs' ? 'Otvoreno' : 'Open'}</span>
    </span>
  );
}

export function TicketPriorityText({
  priority,
  locale = 'en',
}: {
  priority: TicketPriority;
  locale?: 'en' | 'bs';
}) {
  if (priority === 'high') {
    return (
      <span className="text-xs font-semibold text-red-700 whitespace-nowrap">
        {locale === 'bs' ? 'Visok' : 'High'}
      </span>
    );
  }
  if (priority === 'medium') {
    return (
      <span className="text-xs font-medium text-amber-700 whitespace-nowrap">
        {locale === 'bs' ? 'Srednji' : 'Medium'}
      </span>
    );
  }
  return (
    <span className="text-xs text-slate-500 whitespace-nowrap">
      {locale === 'bs' ? 'Nizak' : 'Low'}
    </span>
  );
}
