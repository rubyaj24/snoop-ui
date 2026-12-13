export function List({ items }: { items: string[] }) {
  return (
    <ul>
      {items.map((item) => (
        <li key={item}>
          <article>
            <header>
              <h2>{item}</h2>
              <span>meta</span>
            </header>
            <p>body</p>
          </article>
        </li>
      ))}
    </ul>
  );
}
export function Other({ items }: { items: string[] }) {
  return (
    <ol>
      {items.map((item) => (
        <li key={item}>
          <article>
            <header>
              <h2>{item}</h2>
              <span>meta</span>
            </header>
            <p>body</p>
          </article>
        </li>
      ))}
    </ol>
  );
}
