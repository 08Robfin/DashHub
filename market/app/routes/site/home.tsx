import { env } from "../../../server/env";
import { LandingBody } from "../../components/LandingBody";
import { org, seo } from "../../seo";
import landingCss from "../../styles/landing.css?url";
import type { Route } from "./+types/home";

export const loader = () => ({ origin: env.publicUrl });

export const links: Route.LinksFunction = () => [{ rel: "stylesheet", href: landingCss }];

export function meta({ loaderData: data }: Route.MetaArgs) {
	const origin = data?.origin ?? "";
	const description =
		"Turn a Google Nest Hub, tablet or spare phone into a PC control deck for OBS, Discord and music. DashHub is free and open source for Windows, Linux and macOS.";
	return seo({
		title: "DashHub | PC Control Deck for Nest Hub, Tablets and Phones",
		description,
		origin,
		path: "/",
		jsonLd: [
			{ "@context": "https://schema.org", ...org(origin) },
			{
				"@context": "https://schema.org",
				"@type": "SoftwareApplication",
				name: "DashHub",
				description,
				url: `${origin}/`,
				applicationCategory: "UtilitiesApplication",
				operatingSystem: "Windows, Linux, macOS",
				isAccessibleForFree: true,
				offers: { "@type": "Offer", price: 0, priceCurrency: "USD" },
				downloadUrl: "https://github.com/alexistb2904/DashHub/releases/latest",
				codeRepository: "https://github.com/alexistb2904/DashHub",
				license: "https://github.com/alexistb2904/DashHub/blob/main/LICENSE",
				image: `${origin}/home/hero.webp`,
				screenshot: `${origin}/home/editor.webp`,
			},
			{
				"@context": "https://schema.org",
				"@type": "WebSite",
				name: "DashHub",
				url: `${origin}/`,
				potentialAction: { "@type": "SearchAction", target: `${origin}/extensions?q={search_term_string}`, "query-input": "required name=search_term_string" },
			},
		],
	});
}

export default function Home() {
	return <LandingBody />;
}
