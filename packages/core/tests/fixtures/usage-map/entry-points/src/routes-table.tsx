import { Home } from './Home';
import { Settings } from './Settings';

export const router = [
  { path: '/', element: <Home /> },
  { path: '/settings', Component: Settings },
];
