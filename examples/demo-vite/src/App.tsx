import React from 'react';
import { Layout } from './components/Layout';
import { TokenDemo } from './components/TokenDemo';
import { LayoutDemo } from './components/LayoutDemo';
import { AccessibilityDemo } from './components/AccessibilityDemo';
import { ErrorDemo } from './components/ErrorDemo';

function SectionDivider({ title, description }: { title: string; description: string }) {
  return (
    <div className="mb-8 animate-fade-in">
      <h2 className="text-3xl font-bold text-gray-900 mb-2">{title}</h2>
      <p className="text-lg text-gray-600 max-w-2xl">{description}</p>
    </div>
  );
}

export default function App() {
  return (
    <Layout title="Snoop Demo">
      <div className="space-y-16 animate-slide-up">
        <section className="text-center max-w-3xl mx-auto">
          <h1 className="text-4xl sm:text-5xl font-bold text-gray-900 tracking-tight mb-4">
            Snoop Demo Application
          </h1>
          <p className="text-xl text-gray-600 mb-8">
            Comprehensive showcase of Snoop's inspection capabilities — tokens, layout, accessibility, errors, and more.
          </p>
          <div className="flex items-center justify-center gap-4 flex-wrap">
            <a href="/ui" target="_blank" rel="noopener noreferrer" className="btn-primary">
              Open Snoop UI →
            </a>
            <span className="text-sm text-gray-500">Press Ctrl+Shift+I to inspect elements</span>
          </div>
        </section>

        <SectionDivider
          title="Token Rules"
          description="Hardcoded matches, near matches, undefined variables, duplicates, and overridden tokens"
        />
        <TokenDemo />

        <SectionDivider
          title="Layout Rules"
          description="Proximity issues, zero-size elements, overflow, redundant CSS rules, and selector leaks"
        />
        <LayoutDemo />

        <SectionDivider
          title="Accessibility Rules"
          description="WCAG AA contrast violations and axe-core accessibility issues"
        />
        <AccessibilityDemo />

        <SectionDivider
          title="Error Detection"
          description="Console errors, failed images, render errors, missing required props, and extract candidates"
        />
        <ErrorDemo />

        <footer className="pt-8 border-t border-gray-200">
          <div className="text-center text-sm text-gray-500">
            <p>Open <a href="/ui" target="_blank" rel="noopener noreferrer" className="text-primary-600 hover:underline">Snoop UI</a> to inspect this application</p>
            <p className="mt-2">
              Features demonstrated: <span className="font-mono">token/*</span> • <span className="font-mono">layout/*</span> • <span className="font-mono">a11y/*</span> • <span className="font-mono">render/*</span> • <span className="font-mono">console/*</span> • <span className="font-mono">image/*</span> • <span className="font-mono">prop/*</span> • <span className="font-mono">component/*</span>
            </p>
          </div>
        </footer>
      </div>
    </Layout>
  );
}