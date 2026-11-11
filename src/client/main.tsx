import { render } from 'preact';
import { App } from './app.js';
import './styles.css';

const root = document.getElementById('app');

if (!root) {
  throw new Error('Snoop dashboard root element was not found.');
}

render(<App />, root);
