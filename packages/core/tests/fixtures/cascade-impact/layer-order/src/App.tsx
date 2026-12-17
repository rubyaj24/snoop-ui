import './layer-order.css';

export function App() {
  return (
    <div>
      <div class="base-layer" data-test="base-layer">
        Base layer (lowest priority)
      </div>
      <div class="components-layer" data-test="components-layer">
        Components layer (middle)
      </div>
      <div class="utilities-layer" data-test="utilities-layer">
        Utilities layer (highest priority)
      </div>
    </div>
  );
}
