import './token-impact.css';
import { Button } from './Button';
import { Card } from './Card';
import { Badge } from './Badge';

export function App() {
  return (
    <div class="container">
      <h1>Token Impact Demo</h1>
      <div class="grid">
        <Card title="Primary Button">
          <Button variant="primary">Primary</Button>
        </Card>
        <Card title="Secondary Button">
          <Button variant="secondary">Secondary</Button>
        </Card>
        <Card title="Danger Button">
          <Button variant="danger">Danger</Button>
        </Card>
        <Badge variant="primary">Primary Badge</Badge>
        <Badge variant="secondary">Secondary Badge</Badge>
        <Badge variant="success">Success Badge</Badge>
        <Badge variant="warning">Warning Badge</Badge>
        <Badge variant="error">Error Badge</Badge>
      </div>
    </div>
  );
}
