import { useEffect, useMemo, useRef, useState } from "react";
import { photoUsage, type Album, type ContentIndexStats, type Photo, type PhotoIdentity } from "../core";
import { tauriPhotoPorts } from "./tauriPhotoPorts";

export function usePhotoIdentities(root: string, photos: readonly Photo[] | null, album: Album | null, openingGeneration: number | null = null) {
  const paths = [...new Set([
    ...(photos?.map((photo) => photo.path) ?? []), ...(album ? photoUsage(album).keys() : []),
  ])].sort();
  const pathsJson = JSON.stringify(paths);
  const [retry, setRetry] = useState(0);
  const key = useMemo(() => ({}), [root, photos, pathsJson, retry]);
  const pending = useMemo(() => new Map<string, PhotoIdentity>(
    paths.map((path) => [path, { path, status: "pending" }]),
  ), [pathsJson]);
  const [state, setState] = useState<{
    key: object; identities: ReadonlyMap<string, PhotoIdentity>; stats: ContentIndexStats;
  } | null>(null);
  const previous = useRef<{
    root: string; generation: number | null; retry: number; identities: ReadonlyMap<string, PhotoIdentity>;
    revisions: ReadonlyMap<string, string>; stats: ContentIndexStats;
  } | null>(null);
  const start = useMemo(() => {
    const identities = new Map(pending);
    const stats = { hashedFiles: 0, hashedBytes: 0, cacheHits: 0, elapsedMs: 0 };
    const last = previous.current;
    if (openingGeneration !== null && last?.root === root && last.generation === openingGeneration && last.retry === retry) {
      const revisions = new Map(photos?.map((photo) => [photo.path, photo.revision]));
      for (const [path, identity] of last.identities) {
        if (!identities.has(path) || identity.status === "pending" || identity.status === "error") continue;
        const oldRevision = last.revisions.get(path);
        if (oldRevision !== undefined && revisions.get(path) !== oldRevision) continue;
        if (identity.status === "missing" && revisions.has(path)) continue;
        identities.set(path, identity);
      }
      Object.assign(stats, last.stats);
    }
    return { identities, stats };
  }, [key, pending, root, openingGeneration, retry, photos]);
  useEffect(() => {
    let active = true;
    const identities = new Map(start.identities);
    const paths = [...identities].filter(([, identity]) => identity.status === "pending").map(([path]) => path);
    const stats = { ...start.stats };
    const revisions = new Map(photos?.map((photo) => [photo.path, photo.revision]));
    const publish = () => {
      const snapshot = { identities: new Map(identities), stats: { ...stats } };
      previous.current = { root, generation: openingGeneration, retry, revisions, ...snapshot };
      setState({ key, ...snapshot });
    };
    publish();
    if (!photos) return;
    async function index() {
      for (let start = 0; start < paths.length && active; start += 8) {
        const batch = paths.slice(start, start + 8);
        try {
          const result = await tauriPhotoPorts.index(root, batch);
          if (!active) return;
          if (result.identities.length !== batch.length || batch.some((path) => !result.identities.some((identity) => identity.path === path))) {
            throw new Error("The content index did not return every requested Photo.");
          }
          for (const identity of result.identities) identities.set(identity.path, identity);
          stats.hashedFiles += result.hashedFiles;
          stats.hashedBytes += result.hashedBytes;
          stats.cacheHits += result.cacheHits;
          stats.elapsedMs += result.elapsedMs;
        } catch (cause) {
          if (!active) return;
          for (const path of batch) identities.set(path, { path, status: "error", message: String(cause) });
        }
        publish();
      }
    }
    void index();
    return () => { active = false; };
  }, [root, key, start, photos, openingGeneration, retry]);
  return {
    identities: state?.key === key ? state.identities : start.identities,
    stats: state?.key === key ? state.stats : null,
    retry: () => setRetry((value) => value + 1),
  };
}
