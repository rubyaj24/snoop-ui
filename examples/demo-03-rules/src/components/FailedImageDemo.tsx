import styles from '../tokens.module.css';

export function FailedImageDemo() {
  return (
    <div>
      <p>
        This image has a broken src — it will fail to load:
      </p>
      <img
        src="https://example.com/this-image-does-not-exist-12345.png"
        alt="Broken image"
        style={{ maxWidth: '200px', border: '1px dashed var(--color-border)' }}
      />
      <p className={styles['demo-hardcoded']}>
        When <code>naturalWidth === 0</code>, Snoop reports
        <strong>image/failed</strong>.
      </p>
    </div>
  );
}