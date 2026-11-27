export function ZeroSizeDemo() {
  return (
    <div className="flex gap-4 mt-4">
      <div className="h-5 bg-accent w-0" />
      <div className="w-24 h-0 bg-red-500" />
      <div className="w-0 h-0 bg-gray-500" />
    </div>
  );
}