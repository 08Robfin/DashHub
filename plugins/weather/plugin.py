from dashhub import i18n
from dashhub.api import Plugin, field

GEOCODE = "https://geocoding-api.open-meteo.com/v1/search"
FORECAST = "https://api.open-meteo.com/v1/forecast"
CODES = [
    ((0,), "weather.clear_sky", "sun"), ((1, 2), "weather.partly_cloudy", "cloud-sun"), ((3,), "weather.overcast", "cloud"),
    ((45, 48), "weather.fog", "fog"), ((51, 53, 55, 56, 57), "weather.drizzle", "rain"),
    ((61, 63, 65, 66, 67, 80, 81, 82), "weather.rain", "rain"), ((71, 73, 75, 77, 85, 86), "weather.snow", "snow"),
    ((95, 96, 99), "weather.thunderstorm", "bolt"),
]


class Weather(Plugin):
    id = "weather"
    name = "weather.weather"
    icon = "cloud-sun"
    description = "weather.temperature_and_conditions_for_your_city"
    interval = 900
    settings = [field("city", "weather.city", quick=True, help="weather.example_lyon_the_name_is_sent"),
                field("unit", "weather.unit", kind="select", default="celsius", quick=True,
                      choices=[["celsius", "weather.celsius"], ["fahrenheit", "weather.fahrenheit"]])]
    widgets = [dict(type="weather.now", may=[], label="weather.weather", icon="cloud-sun", w=4, h=2, fields=[
        field("expand", "weather.open_the_forecast_on_tap", kind="bool", default=True),
    ])]

    async def start(self):
        self.place = None

    async def configure(self):
        self.place = None

    def status(self):
        if not (self.config.get("city") or "").strip():
            return self.t("weather.enter_a_city_to_turn_on")
        return self.t("weather.error_error", error=self.error) if self.error else None

    async def poll(self):
        city = (self.config.get("city") or "").strip()
        if not city:
            return {}
        lang = i18n.current()
        if self.place is None or self.place.get("lang") != lang:
            async with self.http.get(GEOCODE, params={"name": city, "count": 1, "language": lang}) as r:
                results = (await r.json()).get("results") or []
            if not results:
                raise RuntimeError(self.t("weather.city_not_found_city", city=city))
            self.place = {**results[0], "lang": lang}
        params = {"latitude": self.place["latitude"], "longitude": self.place["longitude"], "timezone": "auto",
                  "current": "temperature_2m,apparent_temperature,weather_code,is_day",
                  "hourly": "temperature_2m,weather_code,is_day,precipitation_probability", "forecast_hours": 12,
                  "daily": "weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max", "forecast_days": 7,
                  "temperature_unit": "fahrenheit" if self.config.get("unit") == "fahrenheit" else "celsius"}
        async with self.http.get(FORECAST, params=params) as r:
            data = await r.json()
        now, day = data["current"], data["daily"]
        def look(code, is_day=True):
            label, icon = next(((l, i) for codes, l, i in CODES if code in codes), ("", "cloud"))
            return self.t(label), ("moon" if icon in ("sun", "cloud-sun") and not is_day else icon)

        label, icon = look(now["weather_code"], now["is_day"])
        hourly = data.get("hourly") or {}
        hours = [{"time": t[11:16], "temp": round(temp), "icon": look(code, day)[1], "rain": rain}
                 for t, temp, code, day, rain in zip(hourly.get("time", []), hourly.get("temperature_2m", []), hourly.get("weather_code", []),
                                                     hourly.get("is_day", []), hourly.get("precipitation_probability", []))]
        days = [{"date": d, "high": round(hi), "low": round(lo), "icon": look(code)[1], "condition": look(code)[0], "rain": rain}
                for d, code, hi, lo, rain in zip(day.get("time", []), day.get("weather_code", []), day["temperature_2m_max"],
                                                 day["temperature_2m_min"], day.get("precipitation_probability_max", []))]
        return {"hours": hours, "days": days,"city": self.place["name"], "temp": round(now["temperature_2m"]), "feels": round(now["apparent_temperature"]),
                "condition": label, "icon": icon, "high": round(day["temperature_2m_max"][0]),
                "low": round(day["temperature_2m_min"][0]), "is_day": bool(now["is_day"])}
