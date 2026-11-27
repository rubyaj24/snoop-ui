export function ContrastDemo() {
  const lessThan = '<';
  return (
    <div className="mt-4 space-y-3">
      <div className="p-4 border border-gray-300 bg-white text-gray-600">
        <strong>Gray on white</strong> — #999 on #fff ≈ 2.8:1 (fails AA)
      </div>
      <div className="p-4 border border-gray-300 bg-gray-100 text-gray-500">
        <strong>Medium gray on light gray</strong> — #777 on #f0f0f0 ≈ 3.5:1 (fails AA)
      </div>
      <p className="text-xs text-gray-500">
        Snoop computes contrast ratio from computed styles and reports
        <strong>a11y/contrast</strong> when ratio {lessThan} 4.5:1.
      </p>
    </div>
  );
}