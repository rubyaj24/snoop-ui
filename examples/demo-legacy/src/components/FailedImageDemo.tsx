export function FailedImageDemo() {
  return (
    <div className="mt-4">
      <img
        src="https://example.com/this-image-does-not-exist-12345.png"
        alt="Broken image"
        className="max-w-48 border-2 border-dashed border-gray-300"
      />
    </div>
  );
}