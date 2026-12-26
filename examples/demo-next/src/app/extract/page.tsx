import { Layout } from '../../components/Layout';

// INTENTIONAL: this page is a "component/extract-candidate" target.
// 1. The first <section> is a large block of hardcoded markup with no components.
// 2. The three plan <div> blocks are the same structure repeated.
export default function ExtractPage() {
  return (
    <Layout>
      <section className="extract-hero">
        <header>
          <div>
            <h1>Hardcoded landing block</h1>
            <p>This copy lives directly in the page instead of in a component.</p>
          </div>
          <nav>
            <ul>
              <li>
                <a href="/">Home</a>
              </li>
              <li>
                <a href="/components">Components</a>
              </li>
              <li>
                <a href="/dashboard">Dashboard</a>
              </li>
            </ul>
          </nav>
        </header>
        <div>
          <article>
            <div>
              <h2>Fast</h2>
              <p>Scans on save.</p>
            </div>
            <div>
              <h2>Local</h2>
              <p>Nothing leaves your machine.</p>
            </div>
            <div>
              <h2>Safe</h2>
              <p>Edits show a diff first.</p>
            </div>
          </article>
        </div>
      </section>

      <div className="plans">
        <div className="plan">
          <header>
            <h3>Starter</h3>
            <span>$0</span>
          </header>
          <ul>
            <li>One project</li>
            <li>Community support</li>
          </ul>
          <button type="button">Choose</button>
        </div>
        <div className="plan">
          <header>
            <h3>Team</h3>
            <span>$12</span>
          </header>
          <ul>
            <li>Ten projects</li>
            <li>Email support</li>
          </ul>
          <button type="button">Choose</button>
        </div>
        <div className="plan">
          <header>
            <h3>Scale</h3>
            <span>$48</span>
          </header>
          <ul>
            <li>Unlimited projects</li>
            <li>Priority support</li>
          </ul>
          <button type="button">Choose</button>
        </div>
      </div>
    </Layout>
  );
}
