# Updates

The app looks for a newer version by itself, shortly after it opens and once a day after that. It only speaks up when there is one.

## Being offered one

A notice names the version and shows what changed. It sits over the work without stopping it, so you can read it and carry on.

- **Install and Restart** saves your work, closes the project and puts the new version in, then starts the app again. The download is checked against the app's signing key before anything is replaced, so a file that has been tampered with is refused.
- **Later** puts that version aside. You are offered it again next time the app opens.

## Looking yourself

- {app.check-updates} looks straight away and says what it found, even when this is the latest version or the look failed.
- {app.automatic-updates} turns the daily look off. Looking yourself still works. The setting is kept on this computer, not in a project.

Both are greyed out in a build that cannot update itself, such as one built from source without an update key.

## When it cannot

Nothing is said when a daily look fails, since the computer may simply be offline. A look you asked for says what went wrong, and offers to try again.
