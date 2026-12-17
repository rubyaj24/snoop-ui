import './important-wins.css';

export function App() {
  return (
    <div>
      <div class="important-class" data-test="important-wins">
        !important wins over ID
      </div>
      <div id="id-no-important" class="important-class" data-test="id-loses">
        ID loses to !important
      </div>
    </div>
  );
}
