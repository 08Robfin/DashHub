from . import android, companion, editor, extensions, network, onboarding, preferences, push, streamdeck, vision, vision_profiles, hosting

TABLES = [part.routes for part in (preferences, android, companion, extensions, network, onboarding, editor, push, streamdeck, vision, vision_profiles, hosting)]
