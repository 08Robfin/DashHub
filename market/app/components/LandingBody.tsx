import { Link } from "react-router";

/** The landing page body, the same markup the static site shipped. Its behaviour lives in routes/site/home.tsx. */
export function LandingBody() {
	return (
		<main id="main">
			<section className="hero" aria-labelledby="hero-title">
				<h1 id="hero-title" className="rise">
					<span>The screen on your desk,</span> <span>now a control deck for your PC.</span>
				</h1>
				<p className="lede rise">
					DashHub turns a Google Nest Hub, a tablet or any screen with a browser into a touch panel for your stream, your music, Discord, your lights and your AI agents. You lay
					out every page yourself, and everything stays on your own network.
				</p>
				<div className="actions rise">
					<a className="button primary" href="/demo/editor.html">
						Try the editor
						<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">
							<path d="M16.17 11 10.8 5.64l1.42-1.42L20 12l-7.78 7.78-1.42-1.42L16.17 13H4v-2h12.17Z" fill="currentColor" />
						</svg>
					</a>
					<a className="button" href="/download">
						Download DashHub
					</a>
					<span className="fine">Free and open source. Windows, Linux and macOS.</span>
				</div>
			</section>

			<section className="tour" id="tour" aria-label="A tour of the Hub">
				<span className="dock" aria-hidden="true"></span>
				<div className="stage">
					<figure className="device">
						<div className="bezel">
							<div className="screen">
								<iframe src="/demo/hub.html" title="The DashHub Hub, running on made-up data. You can tap it." width="1024" height="600"></iframe>
							</div>
						</div>
						<figcaption>
							This is the real Hub on made-up data. <strong>Tap it, drag a fader, swipe the pages.</strong>
						</figcaption>
					</figure>

					<div className="captions">
						<nav className="chapters" aria-label="Pages of the Hub">
							<button type="button" data-chapter="0" aria-current="true">
								Home
							</button>
							<button type="button" data-chapter="1">
								Music
							</button>
							<button type="button" data-chapter="2">
								Discord
							</button>
							<button type="button" data-chapter="3">
								AI agents
							</button>
							<button type="button" data-chapter="4">
								Mixer
							</button>
							<button type="button" data-chapter="5">
								Your PC
							</button>
							<button type="button" data-chapter="6">
								Stream
							</button>
						</nav>
						<div className="chapter-text" aria-live="polite">
							<article className="chapter on" data-page="0">
								<h2>Everything at a glance.</h2>
								<p>
									The time, the weather, who's talking in your voice channel, the song that's playing and its lyrics. Your mic and headset keys sit right next to
									them, one tap away.
								</p>
							</article>
							<article className="chapter" data-page="2">
								<h2>Now playing, word by word.</h2>
								<p>
									Cover art, controls and lyrics that light up as they're sung, from Spotify or whatever plays in your browser. Skip a track without leaving your
									game.
								</p>
							</article>
							<article className="chapter" data-page="1">
								<h2>Your voice channel, without alt-tab.</h2>
								<p>See who's in the channel and who's talking. Mute, deafen or leave, read the text channel, and set the game and chat volumes on the same page.</p>
							</article>
							<article className="chapter" data-page="3" data-approval>
								<h2>Answer your AI agents from across the desk.</h2>
								<p>
									Claude Code, Codex, Copilot CLI, Gemini CLI and others show what they're working on. When one asks for permission, allow or deny it here. A
									request just came in: try it.
								</p>
							</article>
							<article className="chapter" data-page="4">
								<h2>A mixer under your fingers.</h2>
								<p>SteelSeries Sonar channels, Windows volume and Discord's output as faders. Drag one, or tap its icon to mute it.</p>
							</article>
							<article className="chapter" data-page="5">
								<h2>And the PC itself.</h2>
								<p>
									Lock it, put it to sleep, turn the screen off, open apps and run commands. Keep an eye on the CPU, GPU, memory and the batteries of your mouse
									and controller.
								</p>
							</article>
							<article className="chapter" data-page="0" data-profile="stream">
								<h2>Run the stream from your desk.</h2>
								<p>
									Open OBS and the screen switches to your streaming profile: scenes, the go-live key, the mic, dropped frames and the audio mix. Swipe once for
									Twitch chat and alerts.
								</p>
							</article>
						</div>
					</div>
				</div>
				<div className="steps" aria-hidden="true">
					<div data-step="0"></div>
					<div data-step="1"></div>
					<div data-step="2"></div>
					<div data-step="3"></div>
					<div data-step="4"></div>
					<div data-step="5"></div>
					<div data-step="6"></div>
				</div>
			</section>

			<section className="apps" id="extensions" aria-labelledby="apps-title">
				<div className="apps-head reveal">
					<h2 id="apps-title">Works with the apps you already run.</h2>
					<p>Turn an extension on, sign in if it asks, and its keys and widgets show up in the editor. Version 0.2 brings eight new ones.</p>
				</div>
				<ul className="logos reveal">
					<li className="new mono" style={{ "--brand": "#302E31" } as React.CSSProperties}>
						<svg viewBox="0 0 24 24" width="40" height="40" aria-hidden="true">
							<path
								d="M12,24C5.383,24,0,18.617,0,12S5.383,0,12,0s12,5.383,12,12S18.617,24,12,24z M12,1.109 C5.995,1.109,1.11,5.995,1.11,12C1.11,18.005,5.995,22.89,12,22.89S22.89,18.005,22.89,12C22.89,5.995,18.005,1.109,12,1.109z M6.182,5.99c0.352-1.698,1.503-3.229,3.05-3.996c-0.269,0.273-0.595,0.483-0.844,0.78c-1.02,1.1-1.48,2.692-1.199,4.156 c0.355,2.235,2.455,4.06,4.732,4.028c1.765,0.079,3.485-0.937,4.348-2.468c1.848,0.063,3.645,1.017,4.7,2.548 c0.54,0.799,0.962,1.736,0.991,2.711c-0.342-1.295-1.202-2.446-2.375-3.095c-1.135-0.639-2.529-0.802-3.772-0.425 c-1.56,0.448-2.849,1.723-3.293,3.293c-0.377,1.25-0.216,2.628,0.377,3.772c-0.825,1.429-2.315,2.449-3.932,2.756 c-1.244,0.261-2.551,0.059-3.709-0.464c1.036,0.302,2.161,0.355,3.191-0.011c1.381-0.457,2.522-1.567,3.024-2.935 c0.556-1.49,0.345-3.261-0.591-4.54c-0.7-1.007-1.803-1.717-3.002-1.969c-0.38-0.068-0.764-0.098-1.148-0.134 c-0.611-1.231-0.834-2.66-0.528-3.996L6.182,5.99z"
								fill="currentColor"
							/>
						</svg>
						OBS Studio
					</li>
					<li className="new" style={{ "--brand": "#80F5D2" } as React.CSSProperties}>
						<svg viewBox="0 0 24 24" width="40" height="40" aria-hidden="true">
							<path
								d="M8.6878 1.3459a1.365 1.365 0 0 0-.2734.0058c-.528.066-1.0133.1616-1.4843.3086A10.0568 10.0568 0 0 0 .3208 8.2697c-.147.471-.2445.9583-.3105 1.4863-.091.734.431 1.4041 1.166 1.4961.734.091 1.404-.43 1.496-1.164.05-.406.119-.7316.209-1.0196A7.3736 7.3736 0 0 1 7.727 4.221c.288-.09.6145-.157 1.0195-.207.735-.092 1.255-.7631 1.164-1.4981a1.3394 1.3394 0 0 0-1.2226-1.17Zm4.0488 5.2226c-2.629 0-3.9432.0007-4.9472.5117A4.684 4.684 0 0 0 5.7406 9.131c-.512 1.004-.5117 2.3183-.5117 4.9473v4.289c0 1.502-.001 2.2542.291 2.8282.257.505.6679.9149 1.1719 1.1719.574.292 1.326.291 2.828.291h6.9706c2.628 0 3.9442.0012 4.9472-.5098a4.6883 4.6883 0 0 0 2.0507-2.0508c.512-1.004.5117-2.3182.5117-4.9472v-1.0723c0-2.629.0003-3.9433-.5117-4.9473a4.6883 4.6883 0 0 0-2.0507-2.0508c-1.003-.511-2.3193-.5117-4.9472-.5117zm.537 6.7051c.741 0 1.3399.5998 1.3399 1.3398v2.6836c0 .74-.5988 1.3399-1.3398 1.3399-.74 0-1.3418-.5999-1.3418-1.3399v-2.6836c0-.74.6018-1.3398 1.3418-1.3398zm5.3632 0c.74 0 1.3399.5998 1.3399 1.3398v2.6836c0 .74-.5999 1.3399-1.3399 1.3399-.741 0-1.3398-.5999-1.3398-1.3399v-2.6836c0-.74.5989-1.3398 1.3398-1.3398z"
								fill="currentColor"
							/>
						</svg>
						Streamlabs
					</li>
					<li className="new" style={{ "--brand": "#9146FF" } as React.CSSProperties}>
						<svg viewBox="0 0 24 24" width="40" height="40" aria-hidden="true">
							<path
								d="M11.571 4.714h1.715v5.143H11.57zm4.715 0H18v5.143h-1.714zM6 0L1.714 4.286v15.428h5.143V24l4.286-4.286h3.428L22.286 12V0zm14.571 11.143l-3.428 3.428h-3.429l-3 3v-3H6.857V1.714h13.714Z"
								fill="currentColor"
							/>
						</svg>
						Twitch
					</li>
					<li className="new" style={{ "--brand": "#FF0000" } as React.CSSProperties}>
						<svg viewBox="0 0 24 24" width="40" height="40" aria-hidden="true">
							<path
								d="M23.498 6.186a3.016 3.016 0 0 0-2.122-2.136C19.505 3.545 12 3.545 12 3.545s-7.505 0-9.377.505A3.017 3.017 0 0 0 .502 6.186C0 8.07 0 12 0 12s0 3.93.502 5.814a3.016 3.016 0 0 0 2.122 2.136c1.871.505 9.376.505 9.376.505s7.505 0 9.377-.505a3.015 3.015 0 0 0 2.122-2.136C24 15.93 24 12 24 12s0-3.93-.502-5.814zM9.545 15.568V8.432L15.818 12l-6.273 3.568z"
								fill="currentColor"
							/>
						</svg>
						YouTube Live
					</li>
					<li className="new" style={{ "--brand": "#1ED760" } as React.CSSProperties}>
						<svg viewBox="0 0 24 24" width="40" height="40" aria-hidden="true">
							<path
								d="M12 0C5.4 0 0 5.4 0 12s5.4 12 12 12 12-5.4 12-12S18.66 0 12 0zm5.521 17.34c-.24.359-.66.48-1.021.24-2.82-1.74-6.36-2.101-10.561-1.141-.418.122-.779-.179-.899-.539-.12-.421.18-.78.54-.9 4.56-1.021 8.52-.6 11.64 1.32.42.18.479.659.301 1.02zm1.44-3.3c-.301.42-.841.6-1.262.3-3.239-1.98-8.159-2.58-11.939-1.38-.479.12-1.02-.12-1.14-.6-.12-.48.12-1.021.6-1.141C9.6 9.9 15 10.561 18.72 12.84c.361.181.54.78.241 1.2zm.12-3.36C15.24 8.4 8.82 8.16 5.16 9.301c-.6.179-1.2-.181-1.38-.721-.18-.601.18-1.2.72-1.381 4.26-1.26 11.28-1.02 15.721 1.621.539.3.719 1.02.419 1.56-.299.421-1.02.599-1.559.3z"
								fill="currentColor"
							/>
						</svg>
						Spotify
					</li>
					<li className="new" style={{ "--brand": "#18BCF2" } as React.CSSProperties}>
						<svg viewBox="0 0 24 24" width="40" height="40" aria-hidden="true">
							<path
								d="M22.939 10.627 13.061.749a1.505 1.505 0 0 0-2.121 0l-9.879 9.878C.478 11.21 0 12.363 0 13.187v9c0 .826.675 1.5 1.5 1.5h9.227l-4.063-4.062a2.034 2.034 0 0 1-.664.113c-1.13 0-2.05-.92-2.05-2.05s.92-2.05 2.05-2.05 2.05.92 2.05 2.05c0 .233-.041.456-.113.665l3.163 3.163V9.928a2.05 2.05 0 0 1-1.15-1.84c0-1.13.92-2.05 2.05-2.05s2.05.92 2.05 2.05a2.05 2.05 0 0 1-1.15 1.84v8.127l3.146-3.146A2.051 2.051 0 0 1 18 12.239c1.13 0 2.05.92 2.05 2.05s-.92 2.05-2.05 2.05c-.25 0-.488-.047-.709-.13L12.9 20.602v3.088h9.6c.825 0 1.5-.675 1.5-1.5v-9c0-.825-.477-1.977-1.061-2.561z"
								fill="currentColor"
							/>
						</svg>
						Home Assistant
					</li>
					<li className="new" style={{ "--brand": "#0065D3" } as React.CSSProperties}>
						<svg viewBox="0 0 24 24" width="40" height="40" aria-hidden="true">
							<path
								d="M20.672 9.6c-2.043 0-3.505 1.386-3.682 3.416h-.664c-.247 0-.395.144-.395.384 0 .24.148.384.395.384h.661c.152 2.09 1.652 3.423 3.915 3.423.944 0 1.685-.144 2.332-.453.158-.075.337-.217.292-.471a.334.334 0 0 0-.15-.242c-.104-.065-.25-.072-.422-.02a7.93 7.93 0 0 0-.352.12c-.414.146-.771.273-1.599.273-1.75 0-2.908-1.023-2.952-2.605v-.025h5.444c.313 0 .492-.164.505-.463v-.058C23.994 9.865 21.452 9.6 20.672 9.6zm2.376 3.416h-5l.004-.035c.121-1.58 1.161-2.601 2.649-2.601 1.134 0 2.347.685 2.347 2.606zM9.542 10.221c0-.335-.195-.534-.52-.534s-.52.2-.52.534v2.795h1.04zm4.29 3.817c0 1.324-.948 2.361-2.16 2.361-1.433 0-2.13-.763-2.13-2.333v-.282h-1.04v.34c0 2.046.965 3.083 2.868 3.083 1.12 0 1.943-.486 2.443-1.445l.02-.036v.861c0 .334.193.534.519.534.325 0 .52-.2.52-.534v-2.803h-1.04zm.52-4.351c-.326 0-.52.2-.52.534v2.795h1.04v-2.795c0-.335-.195-.534-.52-.534zM3.645 9.6c-1.66 0-2.31 1.072-2.471 1.4l-.135.278V7.355c0-.347-.199-.562-.52-.562-.32 0-.519.215-.519.562v5.661h1.039v-.015c0-1.249.72-2.592 2.304-2.592 1.29 0 2.001.828 2.001 2.332v.275h1.04v-.246c0-2.044-.973-3.17-2.739-3.17zM0 16.558c0 .347.199.563.52.563.32 0 .519-.216.519-.563v-2.774H0zm5.344 0c0 .347.2.563.52.563s.52-.216.52-.563v-2.774h-1.04z"
								fill="currentColor"
							/>
						</svg>
						Philips Hue
					</li>
					<li className="new mono" style={{ "--brand": "#101010" } as React.CSSProperties}>
						<svg viewBox="0 0 24 24" width="40" height="40" aria-hidden="true">
							<path
								d="m13.8818 8.3964.0261.0196 9.9494 5.7172c-.4884 2.729-1.9196 5.2223-4.0384 7.0253A11.9262 11.9262 0 0 1 12.097 24c-3.1925 0-6.1939-1.2477-8.4527-3.5144C1.3868 18.2188.1427 15.2044.1427 12c0-3.2042 1.244-6.2187 3.5015-8.4854C5.9019 1.248 8.9032 0 12.097 0c2.4394 0 4.7847.7333 6.783 2.1187 1.9526 1.354 3.4466 3.2357 4.3227 5.4422.1112.2829.2149.5736.3051.8657l-2.1255 1.2359a9.4924 9.4924 0 0 0-.2619-.8694c-1.354-3.8303-4.9813-6.4048-9.0237-6.4048C6.8171 2.3883 2.522 6.7005 2.522 12c0 5.2995 4.295 9.6115 9.5748 9.6115 2.052 0 4.0084-.6442 5.6596-1.8647 1.6172-1.1955 2.8036-2.8337 3.4309-4.7364l.0065-.0419L9.5906 8.3048v7.2256l4.0004-2.3138 2.06 1.1811-5.9962 3.4688-2.12-1.2126V7.1943l2.1174-1.2245 4.2309 2.4279-.0013-.0013"
								fill="currentColor"
							/>
						</svg>
						Elgato lights
					</li>
					<li style={{ "--brand": "#5865F2" } as React.CSSProperties}>
						<svg viewBox="0 0 24 24" width="40" height="40" aria-hidden="true">
							<path
								d="M20.317 4.3698a19.7913 19.7913 0 00-4.8851-1.5152.0741.0741 0 00-.0785.0371c-.211.3753-.4447.8648-.6083 1.2495-1.8447-.2762-3.68-.2762-5.4868 0-.1636-.3933-.4058-.8742-.6177-1.2495a.077.077 0 00-.0785-.037 19.7363 19.7363 0 00-4.8852 1.515.0699.0699 0 00-.0321.0277C.5334 9.0458-.319 13.5799.0992 18.0578a.0824.0824 0 00.0312.0561c2.0528 1.5076 4.0413 2.4228 5.9929 3.0294a.0777.0777 0 00.0842-.0276c.4616-.6304.8731-1.2952 1.226-1.9942a.076.076 0 00-.0416-.1057c-.6528-.2476-1.2743-.5495-1.8722-.8923a.077.077 0 01-.0076-.1277c.1258-.0943.2517-.1923.3718-.2914a.0743.0743 0 01.0776-.0105c3.9278 1.7933 8.18 1.7933 12.0614 0a.0739.0739 0 01.0785.0095c.1202.099.246.1981.3728.2924a.077.077 0 01-.0066.1276 12.2986 12.2986 0 01-1.873.8914.0766.0766 0 00-.0407.1067c.3604.698.7719 1.3628 1.225 1.9932a.076.076 0 00.0842.0286c1.961-.6067 3.9495-1.5219 6.0023-3.0294a.077.077 0 00.0313-.0552c.5004-5.177-.8382-9.6739-3.5485-13.6604a.061.061 0 00-.0312-.0286zM8.02 15.3312c-1.1825 0-2.1569-1.0857-2.1569-2.419 0-1.3332.9555-2.4189 2.157-2.4189 1.2108 0 2.1757 1.0952 2.1568 2.419 0 1.3332-.9555 2.4189-2.1569 2.4189zm7.9748 0c-1.1825 0-2.1569-1.0857-2.1569-2.419 0-1.3332.9554-2.4189 2.1569-2.4189 1.2108 0 2.1757 1.0952 2.1568 2.419 0 1.3332-.946 2.4189-2.1568 2.4189Z"
								fill="currentColor"
							/>
						</svg>
						Discord
					</li>
					<li style={{ "--brand": "#FF5200" } as React.CSSProperties}>
						<svg viewBox="0 0 24 24" width="40" height="40" aria-hidden="true">
							<path
								d="M14.08008 0c-1.00234 0-1.8125.80893-1.8125 1.8086v2.57226c-4.01871.7444-7.19505 3.9119-7.93946 7.91992H1.8125c-1.001 0-1.8125.80698-1.8125 1.80664 0 .99833.8115 1.8086 1.8125 1.8086h2.51563C5.18077 20.5094 9.22875 24 14.08008 24 19.54884 24 24 19.56148 24 14.10742c0-4.83662-3.50067-8.87524-8.10742-9.72656V1.80859C15.89258.80893 15.08108 0 14.08008 0ZM4.69336 3.17578c-1.00368 0-1.8164.80955-1.8164 1.81055 0 .99966.81272 1.8125 1.8164 1.8125 1.001 0 1.8164-.81284 1.8164-1.8125 0-1.001-.8154-1.81055-1.8164-1.81055zm9.38672 4.65625c3.46809 0 6.29297 2.81398 6.29297 6.2754 0 3.46006-2.82488 6.27734-6.29297 6.27734-3.46943 0-6.29297-2.81728-6.29297-6.27735 0-3.4614 2.82354-6.27539 6.29297-6.27539zm-.01758 2.4043c-2.14634 0-3.89258 1.73986-3.89258 3.88086S11.91616 18 14.0625 18c2.14634 0 3.89258-1.74182 3.89258-3.88281 0-2.141-1.74624-3.88086-3.89258-3.88086zm0 2.7168c.6455 0 1.16797.51989 1.16797 1.16406 0 .64283-.52246 1.16797-1.16797 1.16797-.64417 0-1.16992-.52514-1.16992-1.16797 0-.64417.52575-1.16407 1.16992-1.16407z"
								fill="currentColor"
							/>
						</svg>
						SteelSeries Sonar
					</li>
					<li style={{ "--brand": "#D97757" } as React.CSSProperties}>
						<svg viewBox="0 0 24 24" width="40" height="40" aria-hidden="true">
							<path
								d="m4.7144 15.9555 4.7174-2.6471.079-.2307-.079-.1275h-.2307l-.7893-.0486-2.6956-.0729-2.3375-.0971-2.2646-.1214-.5707-.1215-.5343-.7042.0546-.3522.4797-.3218.686.0608 1.5179.1032 2.2767.1578 1.6514.0972 2.4468.255h.3886l.0546-.1579-.1336-.0971-.1032-.0972L6.973 9.8356l-2.55-1.6879-1.3356-.9714-.7225-.4918-.3643-.4614-.1578-1.0078.6557-.7225.8803.0607.2246.0607.8925.686 1.9064 1.4754 2.4893 1.8336.3643.3035.1457-.1032.0182-.0728-.164-.2733-1.3539-2.4467-1.445-2.4893-.6435-1.032-.17-.6194c-.0607-.255-.1032-.4674-.1032-.7285L6.287.1335 6.6997 0l.9957.1336.419.3642.6192 1.4147 1.0018 2.2282 1.5543 3.0296.4553.8985.2429.8318.091.255h.1579v-.1457l.1275-1.706.2368-2.0947.2307-2.6957.0789-.7589.3764-.9107.7468-.4918.5828.2793.4797.686-.0668.4433-.2853 1.8517-.5586 2.9021-.3643 1.9429h.2125l.2429-.2429.9835-1.3053 1.6514-2.0643.7286-.8196.85-.9046.5464-.4311h1.0321l.759 1.1293-.34 1.1657-1.0625 1.3478-.8804 1.1414-1.2628 1.7-.7893 1.36.0729.1093.1882-.0183 2.8535-.607 1.5421-.2794 1.8396-.3157.8318.3886.091.3946-.3278.8075-1.967.4857-2.3072.4614-3.4364.8136-.0425.0304.0486.0607 1.5482.1457.6618.0364h1.621l3.0175.2247.7892.522.4736.6376-.079.4857-1.2142.6193-1.6393-.3886-3.825-.9107-1.3113-.3279h-.1822v.1093l1.0929 1.0686 2.0035 1.8092 2.5075 2.3314.1275.5768-.3218.4554-.34-.0486-2.2039-1.6575-.85-.7468-1.9246-1.621h-.1275v.17l.4432.6496 2.3436 3.5214.1214 1.0807-.17.3521-.6071.2125-.6679-.1214-1.3721-1.9246L14.38 17.959l-1.1414-1.9428-.1397.079-.674 7.2552-.3156.3703-.7286.2793-.6071-.4614-.3218-.7468.3218-1.4753.3886-1.9246.3157-1.53.2853-1.9004.17-.6314-.0121-.0425-.1397.0182-1.4328 1.9672-2.1796 2.9446-1.7243 1.8456-.4128.164-.7164-.3704.0667-.6618.4008-.5889 2.386-3.0357 1.4389-1.882.929-1.0868-.0062-.1579h-.0546l-6.3385 4.1164-1.1293.1457-.4857-.4554.0608-.7467.2307-.2429 1.9064-1.3114Z"
								fill="currentColor"
							/>
						</svg>
						Claude Code
					</li>
					<li style={{ "--brand": "#8E75B2" } as React.CSSProperties}>
						<svg viewBox="0 0 24 24" width="40" height="40" aria-hidden="true">
							<path
								d="M11.04 19.32Q12 21.51 12 24q0-2.49.93-4.68.96-2.19 2.58-3.81t3.81-2.55Q21.51 12 24 12q-2.49 0-4.68-.93a12.3 12.3 0 0 1-3.81-2.58 12.3 12.3 0 0 1-2.58-3.81Q12 2.49 12 0q0 2.49-.96 4.68-.93 2.19-2.55 3.81a12.3 12.3 0 0 1-3.81 2.58Q2.49 12 0 12q2.49 0 4.68.96 2.19.93 3.81 2.55t2.55 3.81"
								fill="currentColor"
							/>
						</svg>
						Gemini CLI
					</li>
				</ul>
				<p className="also reveal">
					Also Codex, Copilot CLI and OpenCode, Windows notifications, the batteries of your mouse and controller, the weather and any web API.
				</p>
				<div className="market reveal">
					<div>
						<h3>Find more extensions in the catalog.</h3>
						<p>
							It lists the ones that come with DashHub and the ones other people write, and the app installs them in one click. Writing your own takes a folder with a
							Python file, plus a widget if you want one.
						</p>
					</div>
					<div className="actions">
						<Link className="button primary" to="/extensions">
							Browse extensions
						</Link>
						<Link className="button" to="/publishing">
							Write an extension
						</Link>
					</div>
				</div>
			</section>

			<section className="editor-part" aria-labelledby="editor-title">
				<div className="editor-head reveal">
					<h2 id="editor-title">You design every page.</h2>
					<p>
						Lay out the screen in the editor on your PC. Drag a widget in, resize it, point a key at a hotkey, an app or a command. The screen updates while you work,
						no code involved.
					</p>
					<p>
						Group your pages into profiles, one for games, one for work, one for the stream, and the screen switches when the app in front changes. A key can chain
						actions or call a sequence you named once. Automations run on their own, at a set time or when something changes.
					</p>
					<div className="actions">
						<a className="button primary" href="/demo/editor.html">
							Open the demo editor
							<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">
								<path d="M16.17 11 10.8 5.64l1.42-1.42L20 12l-7.78 7.78-1.42-1.42L16.17 13H4v-2h12.17Z" fill="currentColor" />
							</svg>
						</a>
						<span className="fine">Works best on a computer. Nothing you do there leaves your browser.</span>
					</div>
				</div>
				<a className="editor-shot reveal" href="/demo/editor.html" aria-label="Open the demo editor">
					<img
						src="/demo/media/editor-demo.webp"
						width="2880"
						height="1680"
						loading="lazy"
						alt="The demo editor on the OBS page: the widget library on the left, the Hub in the middle, and on the right the settings of the selected Be right back key, which runs a sequence."
					/>
				</a>
			</section>

			<section className="film" aria-labelledby="film-title">
				<h2 id="film-title" className="reveal">
					Forty seconds, start to finish.
				</h2>
				<div className="film-frame reveal">
					<video
						controls
						preload="none"
						playsInline
						poster="/demo/media/dashhub-film.webp"
						width="1280"
						height="720"
						aria-label="DashHub launch film, 41 seconds, with music">
						<source src="/demo/media/dashhub-film.mp4" type="video/mp4" />
					</video>
				</div>
			</section>

			<section className="setup" id="setup" aria-labelledby="setup-title">
				<h2 id="setup-title" className="reveal">
					Three steps to get going.
				</h2>
				<ol className="track reveal">
					<li>
						<h3>Install it on your PC.</h3>
						<p>An installer for Windows, a .deb, .rpm or AppImage for Linux, and a macOS build with fewer integrations. No admin rights and no account.</p>
					</li>
					<li>
						<h3>Put it on a screen.</h3>
						<p>
							Cast it to a Nest Hub or another Google Cast display in one click, or open its address in any browser on your network: a tablet, a phone, an old laptop.
						</p>
					</li>
					<li>
						<h3>Make it yours.</h3>
						<p>Setup finds the apps on your PC, connects the ones you pick and builds your first profiles. Then the editor takes over.</p>
					</li>
				</ol>
			</section>

			<section className="every" aria-labelledby="every-title">
				<h2 id="every-title" className="reveal">
					Your game on the monitor. Everything else around it.
				</h2>
				<figure className="film-frame reveal">
					<img
						src="/shots/every-screen.webp"
						width="1600"
						height="900"
						loading="lazy"
						alt="A desk at night: a game on the PC monitor, and DashHub on a Nest Hub, a phone and a tablet around the keyboard, with music, the mixer and Discord."
					/>
				</figure>
				<p className="fine reveal">Music on screen: Josh Woodward, CC BY 4.0. Game: Chickenhare and the Treasure of Spiking Beard, CC0.</p>
			</section>

			<section className="details" aria-label="Screens and privacy">
				<div className="reveal">
					<h2>Made for a Nest Hub. Happy on any screen.</h2>
					<ul className="screens">
						<li>
							<span>Google Nest Hub</span>
							<span>Touch, tested every day</span>
						</li>
						<li>
							<span>Nest Hub (2nd gen)</span>
							<span>Touch, tested</span>
						</li>
						<li>
							<span>Nest Hub Max, Lenovo Smart Display</span>
							<span>Reported, not tested here</span>
						</li>
						<li>
							<span>TVs and Chromecast</span>
							<span>As a display to watch</span>
						</li>
						<li>
							<span>Amazon Echo Show</span>
							<span>In Silk, may need reopening</span>
						</li>
						<li>
							<span>Any browser</span>
							<span>Tablet, phone, laptop, Raspberry Pi</span>
						</li>
					</ul>
					<p className="fine">
						<Link to="/guides/google-nest-hub-dashboard">Set up DashHub on a Google Nest Hub</Link>, or <Link to="/docs/faq#without-nest">use a screen you already own</Link>.
					</p>
				</div>
				<div className="reveal">
					<h2>It stays on your network.</h2>
					<p>
						DashHub runs on your PC, with no account and no cloud. By default only the PC and the screen you picked can connect. You choose which other devices may
						watch or press keys, and the editor only answers on the PC itself.
					</p>
					<p className="fine">
						Data leaves the PC only when an extension needs it, such as your city for the weather, or your own Twitch, YouTube or Spotify account once you sign in.
					</p>
				</div>
			</section>

			<section className="close" aria-labelledby="close-title">
				<h2 id="close-title" className="reveal">
					Put that screen to work.
				</h2>
				<div className="actions reveal">
					<a className="button primary" href="/download">
						Download DashHub
					</a>
					<a className="button" href="https://github.com/alexistb2904/DashHub">
						Read the source on GitHub
					</a>
				</div>
			</section>
		</main>
	);
}
