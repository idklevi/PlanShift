import type { ReactNode } from 'react';
import { Icon, type IconName } from './Icon';

export function EmptyState({ icon = 'calendar', title, children, actions }: { icon?: IconName; title: string; children?: ReactNode; actions?: ReactNode }) {
  return (
    <div className="empty">
      <Icon name={icon} className="empty-icon" />
      <h2>{title}</h2>
      {children ? <div className="muted">{children}</div> : null}
      {actions ? <div className="btn-row" style={{ justifyContent: 'center' }}>{actions}</div> : null}
    </div>
  );
}
