import './circular-tokens.css';

export function App() {
  return (
    <div>
      <div class="uses-circular-a" data-test="circular-a">
        Uses --color-a (circular with --color-b)
      </div>
      <div class="uses-circular-b" data-test="circular-b">
        Uses --color-b (circular with --color-a)
      </div>
      <div class="uses-normal" data-test="normal-token">
        Uses --color-normal (no cycle)
      </div>
    </div>
  );
}
