import './tailwind-vs-css.css';

export function App() {
  return (
    <div>
      <div class="tw-bg-blue-500" data-test="tailwind-utility">
        Tailwind utility
      </div>
      <div class="css-bg-red" data-test="custom-css">
        Custom CSS class
      </div>
      <div class="tw-bg-blue-500 css-bg-red" data-test="both-tw-wins">
        Both: Tailwind wins (higher specificity in practice)
      </div>
    </div>
  );
}
