export function AxeDemo() {
  return (
    <div>
      <p className="text-sm text-muted-foreground mb-2">
        Accessibility violations detectable by axe-core:
      </p>
      <ul className="list-disc list-inside space-y-2">
        <li>
          <label className="flex items-center gap-2">
            <input type="checkbox" /> Missing label for checkbox input
          </label>
        </li>
        <li>
          <button className="text-gray-400 bg-transparent border-none">
            Low contrast button text
          </button>
        </li>
        <li>
          <img src="icon.png" alt="" className="inline" /> Missing alt text on image
        </li>
        <li>
          <div role="button" tabIndex={0} className="cursor-pointer px-2 py-1 bg-gray-100 rounded">
            Div used as button without proper role/keyboard handling
          </div>
        </li>
      </ul>
      <p className="mt-2 text-sm text-muted-foreground">
        Enable <code>a11y/axe: 'warning'</code> in <code>snoop.config.ts</code> to
        run axe-core checks. Snoop will report <strong>a11y/axe</strong> for each
        violation found.
      </p>
    </div>
  );
}