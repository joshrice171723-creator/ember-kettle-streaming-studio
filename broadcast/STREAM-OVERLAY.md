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

OBS contains a Twitch follower-goal browser source for `joshriceplays171723`.
Its custom CSS restyles the goal widget and preserves Twitch's count.
OBS contains a visible Twitch Alert Box browser source.
The alert source is intended to handle follows, subscriptions, cheers, and raids.
The current session has not verified either source with a live event.
The overlay shows new subscription and cheer events from IRC.
The top alert plaque shows `STREAM ALERTS` until a real event replaces it.
The plaque returns to its idle label after each event.

The Stripe Checkout link is stored in `overlay-config.js`.
The Twitch video overlay cannot open a viewer's browser when they click its pixels.
Viewers must use the Twitch About panel to open the tip link.
The scene does not receive Stripe payment events.

The footer's last-follower field does not receive Twitch follow events.
The footer's last-sub and last-cheer fields update from new IRC events.
The footer's last-tip field does not receive Stripe payment events.
Static footer values can load from `overlay-config.js`, but they do not update automatically.
Empty footer fields show `Waiting for event`.
Live follow names need a Twitch EventSub receiver.
Live tip names need a signed Stripe webhook receiver.
The now-playing card shows `Music source not connected` until a music source supplies track data.
Do not add sample names, counts, tracks, or payment events.

Test both sources with Twitch's event tools before relying on them live.

Refresh the OBS browser source after changing installed HTML or config files.
Run `python broadcast/ember/setup_warcraft3.py --refresh-artwork` to back up and copy the tracked artwork.
The script stores the styled goal source CSS when it creates or updates an OBS collection.
