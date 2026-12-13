export function Tree({ depth }: { depth: number }) {
  return <div>{depth > 0 ? <Tree depth={depth - 1} /> : null}</div>;
}
