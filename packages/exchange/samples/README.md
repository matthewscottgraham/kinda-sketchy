# Sample asset packages

Exports written by Kinda Sketchy's own exporter, for building and testing an importer against. The format is
described in [decision 0007](../../../docs/decisions/0007-asset-package.md) and checked by
[export-v2.json](../schema/export-v2.json).

| Folder    | Profile | Shows                                                                                       |
| --------- | ------- | ------------------------------------------------------------------------------------------- |
| `loose`   | Images  | One PNG for each asset: a portrait, an untagged image with a pivot, an untrimmed background   |
| `atlas`   | Sprites | A walk of four frames, one held for two ticks, and a prop, packed into one picture            |
| `project` | Both    | A whole project: two packages in the group "Wren", one in no group, and an index naming them |

`project` is what Export All Canvases writes. Its top `export.json` is an index, described by
[decision 0008](../../../docs/decisions/0008-groups-and-project-export.md) and checked by
[exports-v1.json](../schema/exports-v1.json). Every folder it names holds an ordinary package that can also be read
on its own, and each says in its own `export.json` which group it came from.

To read an asset: take `rect` from its texture, and place it at `offset` inside a frame of `size`. The pivot is
measured from that frame's top left, y down. A game that measures from the bottom left uses `size[1] - pivot[1]`.

They are made by `src/samples.test.ts`, which fails if the exporter would now write them differently. After a
deliberate change to the format, write them again:

```
WRITE_SAMPLES=1 npx vitest run packages/exchange
```

Copy these folders into another project to test its importer. They contain no outside assets.
