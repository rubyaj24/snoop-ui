import './specificity-war.css';

export function App() {
  return (
    <div>
      <div id="id-selector" class="class-selector" data-test="id-wins">
        ID selector wins
      </div>
      <div class="class-selector" data-test="class-only">
        Class selector only
      </div>
      <div data-test="type-only">Type selector only</div>
    </div>
  );
}
