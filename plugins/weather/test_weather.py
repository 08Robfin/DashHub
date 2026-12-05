import importlib.util
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parents[1] / "server"))
spec = importlib.util.spec_from_file_location("weather_plugin", HERE / "plugin.py")
weather = importlib.util.module_from_spec(spec)
spec.loader.exec_module(weather)

DATA = {
    "utc_offset_seconds": 3600, "timezone": "Europe/Paris", "elevation": 170.0,
    "current": {"temperature_2m": 3.4, "apparent_temperature": -0.6, "weather_code": 61, "is_day": 0, "relative_humidity_2m": 89,
                "wind_speed_10m": 11.2, "wind_direction_10m": 350, "wind_gusts_10m": 23.4, "visibility": 400.0, "uv_index": 0.04},
    "hourly": {"time": ["2026-12-05T20:00"], "temperature_2m": [3.2], "weather_code": [3], "is_day": [0],
               "precipitation_probability": [10], "precipitation": [0.0]},
    "daily": {"time": ["2026-12-05", "2026-12-06"], "weather_code": [61, 0], "temperature_2m_max": [5.2, 7.0],
              "temperature_2m_min": [1.6, 2.0], "sunrise": ["2026-12-05T08:05", "2026-12-06T08:06"],
              "sunset": ["2026-12-05T16:56", "2026-12-06T16:56"], "daylight_duration": [31863.2, 31790.0]},
    "minutely_15": {"time": ["2026-12-05T20:45", "2026-12-05T21:00"], "precipitation": [0.0, None]},
}
PLACE = {"name": "Lyon", "admin1": "Auvergne-Rhône-Alpes", "country": "France", "country_code": "fr", "latitude": 45.7485, "longitude": 4.8467}

out = weather.shape(DATA, None, PLACE, False, lambda key: key)
assert out["sky"]["rise"] == 1796454300, out["sky"]  # 08:05 in Paris is 07:05 UTC
assert out["sky"]["next_rise"] - out["sky"]["rise"] == 86460
assert out["condition"] == "weather.rain" and out["icon"] == "rain" and out["temp"] == 3 and out["feels"] == -1
assert out["visibility"] == 0.4 and out["uv"] == 0.0 and out["pressure"] is None
assert out["air"] is None and out["soon"] == [{"time": "20:45", "mm": 0}, {"time": "21:00", "mm": 0}]
assert out["days"][0]["rise"] == "08:05" and out["days"][0]["rain"] is None and out["days"][1]["condition"] == "weather.clear_sky"
assert out["place"]["code"] == "FR" and out["place"]["elevation"] == 170 and out["place"]["offset"] == 3600

air = {"european_aqi": 49, "us_aqi": 110, "pm2_5": 30.84, "grass_pollen": 12.3, "birch_pollen": None}
imperial = weather.shape(DATA, air, PLACE, True, lambda key: key)
assert imperial["visibility"] == 0.2 and imperial["units"]["wind"] == "mph" and imperial["place"]["elevation"] == 558
assert imperial["air"]["eu"] == 49 and imperial["air"]["pm2_5"] == 30.8 and imperial["air"]["pollen"] == {"grass": 12.3}
assert weather.shape(DATA, {"european_aqi": None}, PLACE, False, str)["air"] is None
print("weather: ok")
