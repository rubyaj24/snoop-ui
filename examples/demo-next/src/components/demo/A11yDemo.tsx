import { Card } from '../Card';
import '../../styles/rules-demo.css';

// INTENTIONAL: low-contrast text for a11y/contrast, and an icon button with no
// accessible name for a11y/axe (button-name). Both rules run on the element selected in the dashboard.
export function A11yDemo() {
  return (
    <>
      <Card title="a11y/contrast (fails AA)">
        <p className="low-contrast">Pale grey text on white, about 1.9:1.</p>
        <p style={{ color: '#9a9aa8', background: '#ffffff' }}>Inline pale text, about 2.8:1.</p>
      </Card>
      <Card title="a11y/axe (button without a name)">
        <button type="button" data-demo="unnamed-button">
          <span aria-hidden="true">×</span>
        </button>
      </Card>
      <Card title="Passes AA">
        <p>Default ink on white.</p>
      </Card>
    </>
  );
}
