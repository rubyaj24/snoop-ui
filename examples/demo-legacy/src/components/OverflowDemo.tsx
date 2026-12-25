export function OverflowDemo() {
  return (
    <div className="mt-4">
      <div className="w-48 h-24 overflow-auto border border-gray-300 bg-white">
        <div className="w-96 h-48 bg-gradient-to-br from-blue-500 to-red-500" />
      </div>
    </div>
  );
}