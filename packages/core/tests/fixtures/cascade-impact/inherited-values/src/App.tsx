import './inherited-values.css';

export function App() {
  return (
    <div class="parent">
      <div class="child-explicit" data-test="explicit-color">
        Explicit color
      </div>
      <div class="child-inherit" data-test="inherited-color">
        Inherits color from parent
      </div>
      <div class="child-inherit-font" data-test="inherited-font">
        Inherits font from parent
      </div>
    </div>
  );
}
