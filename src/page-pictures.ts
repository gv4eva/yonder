// The pictures of one turn of a chat for a page (src/OwnScreen.tsx): the path and the time of its last change, so a page
// loads a new picture at the same path again. The bridge marks the pictures that belong to the chat (`own`, ofChat in
// bridge/media.ts); each other one stays a path in the text. `given` keeps them, and `media.get` loads only those.
// bridge/start-check.ts checks this file.
export function pictures(media: unknown, given: Set<string>) {
  const list = (Array.isArray(media) ? media : [])
    .filter((m): m is { src: string; v?: number } => !!m && m.kind === "image" && m.own === true && typeof m.src === "string")
    .slice(0, 8);
  for (const m of list) given.add(m.src);
  return list.map((m) => ({ src: m.src, ...(typeof m.v === "number" && { v: m.v }) }));
}
