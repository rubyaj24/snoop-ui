import { lazy } from 'react';
import { PropPage } from './Prop';

const LazyPage = lazy(() => import('./Lazy'));

export function Router() {
  return <Route component={PropPage} lazy={LazyPage} />;
}

function Route(_props: { component: unknown; lazy: unknown }) {
  return null;
}
