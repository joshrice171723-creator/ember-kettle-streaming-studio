# Warcraft 3 stream overlay

The OBS scene is `Hero Wars Raid Desk + Ember` in the `Warcraft 3 Hero Wars` collection.
The scene uses a 1280×720 canvas.
The browser source loads `%LOCALAPPDATA%\WoW Broadcast\Artwork\warcraft3-forge.html`.

The overlay uses the moon and clouds from `hero-wars-night.png`.
The right panel uses the layered city scene in `hero-wars-city.svg`.
The game capture uses Fit bounds at x24, y96, inside a 978×487 aperture.
This preserves the source aspect ratio and shows the complete game capture.
The overlay uses shared gold edges, dark panel faces, cream text, and restrained teal light.
The Twitch goal widget uses OBS custom CSS for the clipped gold frame and live count.
The chat status dot turns green after Twitch IRC connects and amber while it reconnects.

Twitch chat connects to `joshriceplays171723` through anonymous IRC.
IRC does not replay old messages after a browser source starts.
It displays new public chat messages and Twitch emotes when the WebSocket connects.
The OBS Twitch chat dock remains available for moderation and message history.

Twitch's native goal source provides the live follower count and target.
The installed source CSS restyles the native widget and keeps its real count.
The native alert source handles Twitch follow, subscription, cheer, and raid alerts.
The overlay also shows new subscription and cheer events from IRC.
The top alert plaque shows `STREAM ALERTS` until a real event replaces it.
The plaque returns to its idle label after each event.

The Stripe tip link is stored in `overlay-config.js`.
The Twitch video overlay cannot open a viewer's browser when they click its pixels.
Viewers must use the Twitch About panel to open the tip link.
The scene does not receive Stripe payment events.

Follower, subscription, cheer, and tip labels in the footer show `Waiting for event` until their sources provide real values.
The now-playing card shows `Music source not connected` until a music source supplies track data.
Do not add sample names, counts, tracks, or payment events.

Refresh the OBS browser source after changing installed HTML or config files.
Run `python broadcast/ember/setup_warcraft3.py --refresh-artwork` to back up and copy the tracked artwork.
The script stores the styled goal source CSS when it creates or updates an OBS collection.
