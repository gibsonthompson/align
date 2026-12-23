import type { LucideIcon } from 'lucide-react';

// An empty box in one line: what is missing and what would fill it.
export default function EmptyState({ Icon, title, body, big = false, children }: { Icon: LucideIcon; title: string; body: string; big?: boolean; children?: React.ReactNode }) {
  if (!big)
    return (
      <div className="empty">
        <p>
          <b>{title}.</b> {body}
        </p>
        {children}
      </div>
    );
  return (
    <div className="empty big">
      <div className="empty-icon">
        <Icon size={18} strokeWidth={2} />
      </div>
      <div>
        <h3>{title}</h3>
        <p>{body}</p>
        {children}
      </div>
    </div>
  );
}
