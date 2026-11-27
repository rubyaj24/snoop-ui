import styles from './tokens.css';
import {
  TokenDuplicateDemo,
  TokenOverriddenDemo,
  SelectorLeakDemo,
  MissingRequiredPropDemo,
  RenderErrorDemo,
  ConsoleErrorDemo,
  FailedImageDemo,
  ZeroSizeDemo,
  OverflowDemo,
  ContrastDemo,
  AxeDemo,
} from './components';

export default function App() {
  return (
    <div>
      <h1>Snoop 0.3 Rules Demo</h1>
      <p style={{ color: 'var(--color-muted)', marginBottom: '24px' }}>
        Each section below intentionally triggers one of the 11 new 0.3 rules.
        Run <code>snoop scan</code> and open <code>/ui</code> to see the diagnostics.
      </p>

      <section className="rule-section">
        <h2 className="rule-title">token/duplicate</h2>
        <p className="rule-desc">
          Same token (<code>--color-accent</code>, <code>--space-4</code>) defined in
          multiple <code>:root</code> blocks in tokens.css.
        </p>
        <TokenDuplicateDemo />
      </section>

      <section className="rule-section">
        <h2 className="rule-title">token/overridden</h2>
        <p className="rule-desc">
          Hardcoded values (<code>#713fff</code>, <code>16px</code>, <code>24px</code>) that
          exactly match design tokens. Should use <code>var(--token)</code> instead.
        </p>
        <TokenOverriddenDemo />
      </section>

      <section className="rule-section">
        <h2 className="rule-title">selector/leak</h2>
        <p className="rule-desc">
          Global selectors in styles.css: <code>button</code>, <code>.card</code>,
          <code>img</code> — may leak into component scope.
        </p>
        <SelectorLeakDemo />
      </section>

      <section className="rule-section">
        <h2 className="rule-title">prop/missing-required</h2>
        <p className="rule-desc">
          <code>RequiredPropComponent</code> requires a <code>userId</code> prop but
          receives none.
        </p>
        <MissingRequiredPropDemo />
      </section>

      <section className="rule-section">
        <h2 className="rule-title">render/error</h2>
        <p className="rule-desc">
          <code>ErrorBoundary</code> catches a render error from <code>BrokenComponent</code>.
        </p>
        <RenderErrorDemo />
      </section>

      <section className="rule-section">
        <h2 className="rule-title">console/error</h2>
        <p className="rule-desc">
          Component calls <code>console.error</code> during render.
        </p>
        <ConsoleErrorDemo />
      </section>

      <section className="rule-section">
        <h2 className="rule-title">image/failed</h2>
        <p className="rule-desc">
          <code><img src="broken.png" /></code> fails to load (naturalWidth === 0).
        </p>
        <FailedImageDemo />
      </section>

      <section className="rule-section">
        <h2 className="rule-title">layout/zero-size</h2>
        <p className="rule-desc">
          Rendered element with <code>width: 0</code> or <code>height: 0</code>.
        </p>
        <ZeroSizeDemo />
      </section>

      <section className="rule-section">
        <h2 className="rule-title">layout/overflow</h2>
        <p className="rule-desc">
          Element with unintended scrollable overflow (<code>overflow: auto</code>).
        </p>
        <OverflowDemo />
      </section>

      <section className="rule-section">
        <h2 className="rule-title">a11y/contrast</h2>
        <p className="rule-desc">
          Low contrast text (<code>color: #999 on #fff</code> ≈ 2.8:1, below 4.5:1 AA).
        </p>
        <ContrastDemo />
      </section>

      <section className="rule-section">
        <h2 className="rule-title">a11y/axe</h2>
        <p className="rule-desc">
          Accessibility violations detectable by axe-core (enable rule to test).
        </p>
        <AxeDemo />
      </section>
    </div>
  );
}