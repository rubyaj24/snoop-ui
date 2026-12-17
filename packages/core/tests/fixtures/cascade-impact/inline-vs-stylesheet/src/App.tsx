import './inline-vs-stylesheet.css';

export function App() {
  return (
    <div>
      <div class="stylesheet-only" data-test="stylesheet-wins">
        Stylesheet color
      </div>
      <div class="inline-overrides" style={{ color: 'red' }} data-test="inline-wins">
        Inline overrides stylesheet
      </div>
      <div class="inline-overrides" style={{ color: 'blue' }} data-test="inline-wins-2">
        Another inline
      </div>
    </div>
  );
}
