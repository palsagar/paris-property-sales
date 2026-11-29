import { useEffect, useState } from "react";
import { useListStreets, getListStreetsQueryKey } from "@workspace/api-client-react";
import { buildStreetIndex, type StreetIndex } from "./street-search";

// The index is built once per visit and kept here, so the next opening of the picker has it at once.
let built: StreetIndex | null = null;
let building: Promise<StreetIndex> | null = null;

/**
 * The search index of the Streets. The list downloads when the first component that calls this mounts, so a Visitor
 * who never opens the picker never loads it. Null until the index is built, and while the list fails to load.
 */
export function useStreetIndex(): StreetIndex | null {
  const { data } = useListStreets({ query: { queryKey: getListStreetsQueryKey(), staleTime: Infinity, enabled: !built } });
  const [index, setIndex] = useState(built);
  useEffect(() => {
    if (index || !data) return;
    let live = true;
    building ??= buildStreetIndex(data.items).then((i) => (built = i));
    building.then((i) => { if (live) setIndex(i); });
    return () => { live = false; };
  }, [index, data]);
  return index;
}
