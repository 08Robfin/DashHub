from . import editor, extensions, network, onboarding, preferences, vision

TABLES = [part.routes for part in (preferences, extensions, network, onboarding, editor, vision)]
