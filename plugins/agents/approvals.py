"""Translate native permission suggestions into choices bound to one live hook."""
import json
from pathlib import Path

from dashhub import i18n

LOCALES = Path(__file__).parent / "locales"


def choices(agent, event):
    results = {
        "allow": {"behavior": "allow"},
        "deny": {"behavior": "deny", "message": i18n.t("agents.permission_denied_from_dashhub", LOCALES)},
        "defer": None,
    }
    options = [
        {"id": "allow", "label": i18n.t("agents.allow", LOCALES)},
        {"id": "deny", "label": i18n.t("agents.deny", LOCALES)},
    ]
    destinations = {
        "session": i18n.t("agents.allow_for_this_session", LOCALES),
        "localSettings": i18n.t("agents.always_allow_here_on_this_pc", LOCALES),
        "projectSettings": i18n.t("agents.always_allow_for_this_project", LOCALES),
        "userSettings": i18n.t("agents.always_allow_for_my_account", LOCALES),
    }
    suggestions = event.get("permission_suggestions")
    if agent == "claude" and isinstance(suggestions, list):
        for update in suggestions[:10]:
            if not isinstance(update, dict) or update.get("type") != "addRules" or update.get("behavior") != "allow":
                continue
            destination, rules = update.get("destination"), update.get("rules")
            if not isinstance(destination, str) or destination not in destinations or not isinstance(rules, list) or not rules:
                continue
            if not all(isinstance(rule, dict) and isinstance(rule.get("toolName"), str) and
                       isinstance(rule.get("ruleContent", ""), str) for rule in rules):
                continue
            scope = ", ".join(
                f"{r['toolName']}({r['ruleContent']})" if r.get("ruleContent") else f"{r['toolName']} " + i18n.t("agents.whole_tool", LOCALES)
                for r in rules
            )
            if len(scope) > 4000:
                continue
            key = f"remember-{len(options)}"
            options.append({"id": key, "label": destinations[destination], "scope": scope})
            results[key] = {"behavior": "allow", "updatedPermissions": [update]}
    options.append({"id": "defer", "label": i18n.t("agents.answer_in_the_agent", LOCALES)})
    return options, results


def describe(agent, event):
    tool, args = event.get("tool_name"), event.get("tool_input")
    if not isinstance(tool, str) or not tool or not isinstance(args, dict):
        return None
    if agent == "claude" and tool in {"AskUserQuestion", "ExitPlanMode"}:
        return None  # These dialogs need tool-specific input, not a yes/no.
    # Keep all arguments visible for review, including network targets and file contents.
    detail = json.dumps(args, ensure_ascii=False, indent=2)
    if len(detail) > 12000:
        return None
    return tool, detail
