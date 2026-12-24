# Projects and saving

A project is a folder of small text files, with one or more canvases, their layers and the project's palettes. You can move or copy the folder, and keep it in Git.

## Saving

Changes are saved about a second and a half after you make them, and again when you leave the window. The top bar says whether everything is saved. {project.save} saves straight away.

If saving fails, the top bar says why and keeps trying. Your work stays open.

## Opening

{project.open} asks for the project's folder. The start screen lists recent projects. Removing one from the list does not delete it.

{project.rename} changes the name shown in the app and in exports, and leaves the folder's name alone. {project.close} goes back to the start screen.

## Backups

A copy is kept each time you open a project, up to the last 10 versions. {project.backups} shows them.

A backup opens as read-only. To work on one, copy its folder somewhere else and open the copy.

## When files change outside the app

Switching branch in Git, or another program, can change a project while it is open. The app then asks which version to keep:

- **Use the Folder's Version** loads the files as they are now. This clears undo.
- **Keep This Version** saves what is on screen over the folder, after backing the folder up.
- **Decide Later** leaves both alone. Nothing is saved until you choose.

## Interrupted saves

If the computer stops during a save, the next opening finishes it. If the files have changed since, the app asks first.

## Read-only projects

A project opens as read-only when it is a backup, when a newer version of the app made it, or when part of it could not be read. The app says which. You can look around and export.
