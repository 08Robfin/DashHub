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

The ID, secret and token stay on your PC. If something goes wrong, the [Discord guide on the website](https://dashhub.alexistb.com/docs/discord) covers the usual problems.
