"""Store pages for the games Steam doesn't sell: Epic's own catalog on this PC, GOG's and Microsoft's public store APIs, and
Steam's store when it sells the same game under the same name. None of these needs an account or a key."""

import base64
import html
import json
import re
from urllib.parse import quote, urlsplit

GOG_PRODUCT = "https://api.gog.com/products/{id}?expand=description,screenshots&locale={locale}"
GOG_GAME = "https://api.gog.com/v2/games/{id}?locale={locale}"
XBOX = ("https://displaycatalog.mp.microsoft.com/v7.0/products/lookup?alternateId=PackageFamilyName&value={family}"
        "&market={market}&languages={language}&fieldsTemplate=details")
STEAM_SEARCH = "https://store.steampowered.com/api/storesearch/?term={term}&l={language}&cc=US"
IMAGE_HOSTS = (".steamstatic.com", ".akamaihd.net", ".gog-statics.com", ".gog.com", ".epicgames.com", ".unrealengine.com",
               ".s-microsoft.com")
MARKETS = {"en": "US", "fr": "FR", "de": "DE", "es": "ES", "it": "IT", "pt": "BR", "nl": "NL", "pl": "PL", "ru": "RU", "uk": "UA",
           "tr": "TR", "ja": "JP", "zh": "CN", "ko": "KR", "id": "ID", "nb": "NO"}


def image_ok(url):
    parts = urlsplit(url) if isinstance(url, str) else None
    return bool(parts) and parts.scheme == "https" and ("." + (parts.hostname or "")).endswith(IMAGE_HOSTS)


def absolute(url):
    url = str(url or "")
    return "https:" + url if url.startswith("//") else url


def plain(value, limit=600):
    text = re.sub(r"<br\s*/?>|</p>|</li>", " ", str(value or ""), flags=re.I)
    return re.sub(r"\s+", " ", html.unescape(re.sub(r"<[^>]*>", "", text))).strip()[:limit]


def page(text="", genres=(), released="", developer="", shots=(), cover=None):
    """The shape of Steam's store page in plugin.py, plus the address of a tall cover."""
    return {"text": plain(text), "genres": [plain(g, 40) for g in genres if g][:5], "released": plain(released, 40),
            "developer": plain(developer, 120), "score": None, "shots": [s for s in (absolute(x) for x in shots) if image_ok(s)][:10],
            "cover": absolute(cover) if image_ok(absolute(cover)) else None}


def same_name(name):
    return re.sub(r"[^\w]+", " ", re.sub(r"[™®©]", "", str(name or ""))).strip().casefold()


def steam_match(found, name):
    """The app id Steam's store search gives for this exact name, or None: a near match could be another game."""
    want = same_name(name)
    for item in (found.get("items") or []) if isinstance(found, dict) else []:
        if isinstance(item, dict) and item.get("type") == "app" and same_name(item.get("name")) == want and str(item.get("id", "")).isdigit():
            return str(item["id"])
    return None


def gog_page(product, game=None):
    """A GOG game's page from api.gog.com: products/<id> for the text and screenshots, v2/games/<id> for the cover."""
    if not isinstance(product, dict) or not product.get("title"):
        return None
    game = game if isinstance(game, dict) else {}
    embedded, links = game.get("_embedded") or {}, game.get("_links") or {}
    shots = [s["formatter_template_url"].replace("{formatter}", "ggvgm") for s in product.get("screenshots") or []
             if isinstance(s, dict) and isinstance(s.get("formatter_template_url"), str)]
    description = product.get("description") or {}
    developers = [d.get("name") for d in embedded.get("developers") or [] if isinstance(d, dict)]
    genres = [t.get("name") for t in embedded.get("tags") or [] if isinstance(t, dict)]
    released = str(product.get("release_date") or "")[:10]
    return page(description.get("full") or description.get("lead") if isinstance(description, dict) else "", genres, released,
                ", ".join(d for d in developers if d), shots, (links.get("boxArtImage") or {}).get("href"))


def xbox_page(found):
    """An Xbox game's page from Microsoft's public store catalog."""
    products = found.get("Products") or ([found["Product"]] if isinstance(found.get("Product"), dict) else []) if isinstance(found, dict) else []
    product = products[0] if products and isinstance(products[0], dict) else None
    if not product:
        return None
    props = (product.get("LocalizedProperties") or [{}])[0]
    images = [i for i in props.get("Images") or [] if isinstance(i, dict)]
    pick = lambda purpose: [i.get("Uri") for i in images if i.get("ImagePurpose") == purpose]
    market = (product.get("MarketProperties") or [{}])[0]
    category = (product.get("Properties") or {}).get("Categories") or [(product.get("Properties") or {}).get("Category")]
    return page(props.get("ProductDescription") or props.get("ShortDescription"), category, str(market.get("OriginalReleaseDate") or "")[:10],
                props.get("DeveloperName") or props.get("PublisherName"), pick("Screenshot"), (pick("Poster") or pick("BoxArt") or [None])[0])


def epic_page(item):
    """An Epic game's page from the catalog Epic's launcher or Heroic keeps on this PC."""
    if not isinstance(item, dict):
        return None
    meta = item.get("metadata") if isinstance(item.get("metadata"), dict) else item
    images = [i for i in meta.get("keyImages") or [] if isinstance(i, dict)]
    pick = lambda *kinds: [i.get("url") for k in kinds for i in images if i.get("type") == k]
    release = [r for r in meta.get("releaseInfo") or [] if isinstance(r, dict)] if isinstance(meta.get("releaseInfo"), list) else []
    released = str((release[0].get("dateAdded") if release else None) or meta.get("creationDate") or "")[:10]
    found = page(meta.get("description"), [], released, meta.get("developer"), pick("Screenshot"), (pick("DieselGameBoxTall", "OfferImageTall") or [None])[0])
    return found if found["text"] or found["cover"] else None


def epic_catcache(data):
    """Epic's launcher keeps its catalog as base64 JSON: the items by catalog id."""
    try:
        items = json.loads(base64.b64decode(data))
    except ValueError:
        return {}
    return {str(i["id"]): i for i in items if isinstance(i, dict) and i.get("id")} if isinstance(items, list) else {}


def steam_search_url(name, language):
    return STEAM_SEARCH.format(term=quote(name[:100]), language=language)
