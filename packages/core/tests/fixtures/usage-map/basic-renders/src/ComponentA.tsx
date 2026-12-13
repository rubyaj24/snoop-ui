import { ComponentB } from './ComponentB';
import { ComponentC } from './ComponentC';

export function ComponentA() {
  return (
    <div>
      <ComponentB />
      <ComponentC />
    </div>
  );
}
