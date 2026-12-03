"""Pass a live PermissionRequest to DashHub, falling back to the agent on failure."""
import http.client
import json
import sys


def main(agent, port):
    payload = sys.stdin.buffer.read()
    connection = http.client.HTTPConnection("127.0.0.1", int(port), timeout=48)
    try:
        connection.request("POST", f"/p/agents/{agent}-approval", payload,
                           {"Content-Type": "application/json"})
        response = connection.getresponse()
        if response.status == 200:
            result = json.load(response)
            if isinstance(result, dict) and result.get("hookSpecificOutput"):
                print(json.dumps(result))
    except (OSError, ValueError, http.client.HTTPException):
        pass
    finally:
        connection.close()


if __name__ == "__main__":
    main(*sys.argv[1:])
