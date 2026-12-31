// The Doc Designer's captions for one document's header table, kept current like the rest of its screen definition.

import { useScreenFields } from './useScreenFields';
import { captionOf } from '../lib/captions';

/** Returns `cap(code, fallback)` for the document saved in `table` ('TrnHdrQTN' ...). */
export function useCaptions(table) {
  const { screen } = useScreenFields(`table:${table ?? ''}`);
  return (code, fallback) => captionOf(screen, code, fallback);
}
