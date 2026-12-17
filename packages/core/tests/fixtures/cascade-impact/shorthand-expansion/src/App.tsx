import './shorthand-expansion.css';

export function App() {
  return (
    <div>
      <div class="shorthand-padding" data-test="shorthand-expands">
        Padding shorthand expands to 4 longhands
      </div>
      <div class="shorthand-margin" data-test="margin-shorthand">
        Margin shorthand
      </div>
      <div class="border-shorthand" data-test="border-shorthand">
        Border shorthand
      </div>
    </div>
  );
}
