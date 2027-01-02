# 0014: Components

**Status:** proposed, 3 January 2027. It plans milestone 15.

A component is artwork kept once and placed many times: a door that appears in thirty rooms, a button in twenty
screens, a character's hand in every frame of a walk. Editing the one the rest come from changes them all. This
plans components for this app, and nothing else in the table row: the library, the asset browser, tags and
templates are milestone 16 and are not planned here.

## What is hard here

Not the drawing. An instance draws what its component holds, and the app already draws a group of objects at a
transform. Three other things are hard.

**Everything that walks a canvas would have to know about a new kind of object.** A group is handled in 69
places outside the tests: drawing, hit testing, bounds, the lasso, the changed-area check, the SVG writer, the
outline, the layer list. A new object type that holds children the same way means touching all of them, and each
one is a chance to forget a case.

**A component is shared, so an edit to it is not an edit to one canvas.** The document keeps a history per
canvas and one for the project, and undo puts steps from different histories in order by a counter. A component
edited from canvas A, while its instances sit on canvas B, belongs to neither history.

**An instance that can be changed stops being the same as its component.** That is the point of an override, and
it is also where this kind of feature usually goes wrong: an instance drifts field by field until nobody can
tell what it still takes from its source, and an edit to the source appears to do nothing.

## Where the code lives

- `packages/document`: the component type, instances, the expansion that turns one into drawable objects, the
  loop check, the edits, and the file format.
- `packages/editor`: entering an instance, what can be selected inside one, and making a component from what is
  selected.
- `packages/render`: nothing new, if the expansion is done before the renderer sees the canvas.
- `packages/svg`: writing instances out and reading them back.
- `apps/studio`: the Components panel, the commands, and what the Layers panel shows for an instance.

## What a component is

A component is a named list of objects with a size, kept by the project rather than by a canvas:

```ts
export interface Component {
  readonly id: Id;
  readonly name: string;
  /** The box the artwork is drawn in, which is what an instance is sized and placed by. */
  readonly width: number;
  readonly height: number;
  readonly objects: readonly SceneObject[];
  readonly properties: readonly ComponentProperty[];
  readonly extra?: Extra;
}
```

It is not a canvas. A canvas carries guides, perspective, symmetry, regions, sequences and export settings, none
of which a component has any use for, and making one a component would mean saying what happens to all six.

The project lists components the way it lists canvases, so the list has its own undo and its own order:

```ts
export interface Project {
  // ...
  readonly components: readonly ComponentEntry[];
}

export interface DocumentState {
  readonly project: Project;
  readonly canvases: Readonly<Record<Id, Canvas>>;
  readonly components: Readonly<Record<Id, Component>>;
}
```

`SketchDocument` gains `editComponent(id, edit, gesture?)` beside `editCanvas`, with a history of its own. The
counter that orders steps across histories already exists, so undo after editing a component and then a canvas
undoes them in the order they were made, wherever they were made from.

## What an instance is

```ts
export interface Instance extends ObjectBase {
  readonly type: "instance";
  readonly component: Id;
  /** Values for the component's properties, by property id. Anything missing takes the property's default. */
  readonly values?: Readonly<Record<Id, PropertyValue>>;
}
```

It has no children. Its size comes from the component, its place and scale from its transform, and everything
else about it from the values it gives. An instance is therefore a few dozen bytes whatever it holds, which is
what makes five hundred of them cheap to keep and to save.

### Expansion

`expandCanvas(components, canvas)` returns the canvas with every instance replaced by a group holding the
component's objects, each child's id made unique to the instance, and the group marked with the instance it came
from. It is the same shape of function as `hideItems` in `frames.ts`, which already returns a canvas for showing
only, and it follows the same rule: anything that did not change is returned as it was, so the renderer's caches,
which are keyed by object identity, still hit.

This is the answer to the first hard thing. The renderer, the hit test, the bounds, the lasso, the changed-area
check and the exporters all keep working on groups and never learn what an instance is. The cost is one pass
over a canvas when a component changes, memoised per canvas by the component records it used, and a canvas with
no instances returns itself.

Where an instance does have to be known is small and deliberate: the layer list draws it with its own icon and
does not open it, the Select tool treats the expanded group as one object until the instance is entered, and the
file writer writes the instance rather than what it expanded to.

## Properties

A component can say which parts of itself an instance is allowed to change. Nothing else can be changed.

```ts
export interface ComponentProperty {
  readonly id: Id;
  readonly name: string;
  readonly kind: "colour" | "number" | "text" | "boolean" | "choice";
  /** Choices, for "choice". */
  readonly options?: readonly string[];
  readonly value: PropertyValue;
  /** What the property sets: an object inside the component, and one field of it. */
  readonly targets: readonly { readonly object: Id; readonly field: PropertyField }[];
}

export type PropertyField = "fill" | "stroke" | "strokeWidth" | "opacity" | "visible" | "text";
export type PropertyValue = string | number | boolean;
```

This is the answer to the third hard thing. An instance holds values for named properties, not a patch of
arbitrary fields, so what it may differ in is written down in one place, in the component, and is the same for
every instance of it. An instance that gives no values is exactly its component.

A variant or a state is a property of kind "choice" whose targets are the `visible` field of the objects it
switches between: "State: normal, hover, pressed" is one property with three options and three targets. That is
enough for the cases this app has, and it needs no second mechanism.

**Not in this milestone:** an instance changing a field the component did not expose, moving a child of an
instance, and a property that sets something on a nested instance's own properties.

## Nesting and loops

A component's objects may hold instances of other components. A component may not contain, directly or through
any depth of other components, an instance of itself. The check is a walk of the component graph, run when an
instance is added or a component is edited, and a change that would make a loop is refused with a message that
names the two components. The same walk gives the dependency order used to expand nested instances from the
inside out, and is cached until a component changes.

## Making and editing one

- **Make Component** takes what is selected, puts it in a new component sized to the selection's box, and leaves
  an instance of it in place. One undo step.
- **Place** is a drag from the Components panel onto the canvas, or double-clicking an entry to drop one in the
  middle of the view.
- **Edit Component** opens the component in the canvas area, in place of the canvas, with a bar saying which
  component is open and how many instances it has. Editing is ordinary editing: the same tools, the same panels.
- **Entering an instance** by double-clicking it opens its component the same way, so the common case of "fix
  this door" is two clicks from the artwork.
- **Detach Instance** replaces an instance with a plain group holding what it expanded to. It is the way out,
  and it is one undo step.
- **Delete** a component that instances still use asks first, says how many there are, and detaches them.

The Components panel is a dockable panel like the others, listing components by name with a thumbnail, and it is
where properties are added and named.

## Files

A component is a folder beside the canvases, written the same way a layer is, one object per line:

```
components/<name>--<id>/component.json
components/<name>--<id>/objects.jsonl
```

`component.json` holds the name, the size and the properties; `objects.jsonl` holds the artwork. The project
file lists components in order, as it lists canvases. This keeps the promise the format already makes: the same
project gives the same bytes, and a change to one component is a change to one file in Git.

An instance is one line in a layer file, holding its component's id and its values.

A project written by this version and opened in an older one reads instances as unknown objects, which the older
version keeps and writes back unchanged but cannot draw. That is the same bargain as every other object added
since 1.0, and it is why the format version goes up.

## SVG

An instance is written out expanded, as a group with `data-ks-component` and `data-ks-values` beside it, and the
reader turns those back into an instance when a component of that id is in the file's own `<defs>`. Components
are written once each into `<defs>` as a `<symbol>`, so a file with thirty doors holds one door. An instance
whose component is missing reads back as a plain group, which is the same thing Detach does.

## Risks

- **Expansion cost on a big canvas.** Five hundred instances of a component holding fifty objects is twenty-five
  thousand objects to walk when that component changes. The memoisation is per canvas and per component record,
  so editing a different component costs nothing, and editing this one costs one pass. The acceptance run
  measures it.
- **Undo across histories.** Editing a component while a canvas is open means two histories in one gesture when
  Make Component runs. It is one step because the project edit, the component edit and the canvas edit share a
  gesture id, which the history already supports.
- **The Layers panel getting noisy.** An instance is one row, never opened. Its contents are seen by entering it.

## Build order

1. The component type, the project's list of them, the document's third history, and the file format.
2. Expansion, the loop check, and the dependency order, with the renderer and hit testing left untouched.
3. Make Component, Place, Detach, and entering one: the whole loop, with no properties yet.
4. Properties, their values on an instance, and the panel that names them.
5. SVG out and back, help, the large-project run, and the roadmap.

## To settle

1. Does an instance scale its strokes, or keep their widths? Scaling is what a sprite wants; keeping is what an
   interface mock wants. The transform already scales strokes everywhere else, which argues for scaling.
2. Should a component carry its own palette, so a recolour inside it cannot reach the rest of the project?
3. What a text property does to a text box that has been laid out: refit the box, or let the text overflow.
4. Whether Edit Component opens in place of the canvas or beside it in a split, which is nicer but is panel work
   that belongs to milestone 16.
