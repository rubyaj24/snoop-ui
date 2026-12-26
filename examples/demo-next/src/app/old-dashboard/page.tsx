import { redirect } from 'next/navigation';

// INTENTIONAL: a route that redirects, so the route sweep has a redirect to follow.
export default function OldDashboard() {
  redirect('/dashboard');
}
