# Link Discord

<p align="center">
  <img src="media/discord.webp" alt="The Discord page on a Nest Hub: the voice channel with who's talking, the text channel, mic and output faders, and keys for mute, deafen and push to talk" width="480">
</p>

Discord only talks to apps you create yourself, so you make a small one for DashHub. It's free, takes about two minutes and needs no code. Open Discord on your PC and sign in first. The developer portal is only in English, so the button names below are in English.

1. Open https://discord.com/developers/applications and sign in with your usual Discord account.
2. Click **New Application** in the top right. Name it DashHub, tick the box to accept the terms and click **Create**.
3. In the menu on the left, click **OAuth2**.
4. Under **Redirects**, click **Add Redirect**, type `http://localhost` and click **Save Changes** in the bar at the bottom.
5. Under **Client ID**, click **Copy** and paste it in DashHub: in the setup assistant, or later in the editor under **Extensions → Discord**.
6. Under **Client Secret**, click **Reset Secret**, confirm, then copy the code and paste it in DashHub too. Discord shows it only once. If you lose it, reset it again.
7. Save in DashHub. Discord opens a window on your PC asking whether DashHub can connect. Click **Authorize**.

If you click **Cancel** or wait two minutes, DashHub stops asking. To get Discord's window again, save the Discord settings in DashHub again, change the ID or secret, or restart Discord.

The ID, secret and token stay on your PC. If something goes wrong, the [Discord guide on the website](https://dashhub.alexistb.com/docs/discord) covers the usual problems.

## Options

- **Show Discord notifications** (on by default) shows Discord's notifications in DashHub's notification center. DashHub asks Discord for `rpc.notifications.read` only while this is on.
- **Read channel messages** (on by default) is needed by the **Channel messages** widget. DashHub asks for `messages.read` only while this is on and such a widget is on a page.

If you decline one of these in Discord's window, DashHub keeps the login you already approved and turns off only that feature. Turn the option off and on again to be asked once more. Discord asks you again whenever DashHub needs a different set of permissions, so the soundboard uses only the ones you already approved (`identify` and `rpc`).

## Soundboard

While you are in a voice channel, the **Discord soundboard** widget shows the sounds Discord lets you play there, Discord's own first and then your server's, each with its emoji. A tap plays the sound in your call, as Discord's soundboard button does. A **Discord sound** button does the same from any page or automation; pick its sound while you are in a voice channel. Discord's limits still apply: its cooldown, Nitro for another server's sounds, and channels where the soundboard is off. When Discord refuses, DashHub shows Discord's message.

## Troubleshooting

| Problem | What to try |
|---|---|
| "Discord login was refused … Missing redirect_uri" | Your application has no redirect. In the developer portal, open it, go to **OAuth2**, add `http://localhost` under **Redirects** and click **Save Changes**. Then save the Discord settings in DashHub again. |
| No approval window after a Cancel | DashHub stops asking after a Cancel. Save the Discord settings in DashHub again, or restart Discord. |
| "Push to talk is on but no key is set" | Discord is in push to talk with no key bound, so nobody hears you. Tap the warning to switch back to voice activity, or set a key in Discord. |
| The soundboard says it isn't available | Your Discord version doesn't offer it to apps. DashHub tries again after five minutes. |
| Discord runs as Flatpak, Snap or Vesktop on Linux | DashHub also looks for Discord's socket in those sandboxes. |
