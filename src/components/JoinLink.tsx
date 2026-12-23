import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { callRoomPath } from '@/lib/calls';

/** A consult's join button: Vyasa's own call opens in the same tab; any other link (a doctor's Meet) in a new one. */
export function JoinLink({ href, className, title, children }: { href: string; className?: string; title?: string; children: ReactNode }) {
  const path = callRoomPath(href);
  if (path) return <Link to={path} className={className} title={title}>{children}</Link>;
  return <a href={href} target="_blank" rel="noreferrer" className={className} title={title}>{children}</a>;
}

/** True when the link is Vyasa's own call (so no "meeting hasn't started" hints are needed). */
export const isVyasaCall = (href?: string | null) => !!callRoomPath(href);
