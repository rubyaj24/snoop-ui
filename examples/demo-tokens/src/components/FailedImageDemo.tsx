import styles from '../styles.css';

export function FailedImageDemo() {
  return (
    <div style={{ marginTop: 'var(--space-4)' }}>
      <img
        src="https://example.com/this-image-does-not-exist-12345.png"
        alt="Broken image"
        style={{ maxWidth: '200px', border: '1px dashed var(--color-border)' }}
      />
    </div>
  );
}