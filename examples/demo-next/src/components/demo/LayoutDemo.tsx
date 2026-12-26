import { Card } from '../Card';
import '../../styles/rules-demo.css';

// INTENTIONAL: each block triggers one Snoop layout rule once it is measured.
export function LayoutDemo() {
  return (
    <>
      <Card title="layout/proximity">
        <div className="chip-row">
          <span className="chip" />
          <span className="chip" />
        </div>
        <p>Spaced correctly (no finding):</p>
        <div className="chip-row chip-row--spaced">
          <span className="chip" />
          <span className="chip" />
        </div>
      </Card>
      <Card title="layout/zero-size">
        <div className="zero-box" data-demo="zero-size" />
        <p>The empty div above renders with a 0x0 box.</p>
      </Card>
      <Card title="layout/overflow">
        <div className="overflow-box">
          This sentence is much wider than its 120px container and is clipped.
        </div>
      </Card>
    </>
  );
}
