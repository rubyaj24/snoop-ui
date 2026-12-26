import { Leaf } from './Leaf';
import { Missing } from '@/Missing';

export function Root() {
  return (
    <div>
      <Leaf />
      <Missing />
    </div>
  );
}
