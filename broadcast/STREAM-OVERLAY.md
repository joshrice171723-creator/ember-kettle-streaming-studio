# Warcraft 3 stream overlay

The active OBS scene uses `Hero Wars forge and Twitch chat` as its background layer.
The source template is `forge.html`.
The template includes the game frame, Twitch chat, follower goal, recent event labels, alert banner, tip link, and music card.

The chat connects to `joshriceplays171723` and renders Twitch emotes.
The chat can update the latest subscription and cheer labels.
The alert banner can show subscription, cheer, and raid events received through Twitch chat.

Follower counts, goals, tips, and music need connected data sources.
Do not show sample names, amounts, or payment links to viewers.

The installed settings file is `%LOCALAPPDATA%\WoW Broadcast\Artwork\overlay-config.js`.
Set `followerCount` and `followerGoal` to display a configured goal.
Set `tipUrl` to a public HTTPS payment page to show the tip button.
Set `track` and `artist` to show current music details.
Set `lastFollower`, `lastSubscription`, `lastCheer`, and `lastTip` to show recent activity.
These values stay static until an event service updates them.

Connect a Twitch alert service to get live follower events and goals.
Connect a payment provider to accept external tips.
These services require account authorization and payment setup.
Twitch Bits and subscriptions use Twitch monetization settings.

OBS can keep the old browser page in memory while it stays open.
Refresh the browser source after the stream ends to load file changes.
