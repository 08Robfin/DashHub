from types import SimpleNamespace
from unittest import mock

from dashhub import interfaces

AF_INET, AF_INET6 = SimpleNamespace(name="AF_INET"), SimpleNamespace(name="AF_INET6")


def addr(ip, mask, family=AF_INET):
    return SimpleNamespace(family=family, address=ip, netmask=mask)


ADDRESSES = {
    "Ethernet": [addr("192.168.1.20", "255.255.255.0"), addr("fe80::1", "ffff::", AF_INET6)],
    "Tailscale": [addr("100.94.95.26", "255.255.255.255")],
    "Wi-Fi": [addr("10.0.0.5", "255.255.0.0")],
    "ProtonVPN": [addr("10.2.0.2", "255.255.255.0")],
    "Loopback": [addr("127.0.0.1", "255.0.0.0")],
    "Auto": [addr("169.254.3.3", "255.255.0.0")],
    "Down": [addr("192.168.9.9", "255.255.255.0")],
}
STATS = {name: SimpleNamespace(isup=name != "Down") for name in ADDRESSES}

with mock.patch.object(interfaces.psutil, "net_if_addrs", return_value=ADDRESSES), mock.patch.object(interfaces.psutil, "net_if_stats", return_value=STATS):
    found = interfaces.networks()
    assert [(n["name"], n["kind"]) for n in found] == [("Ethernet", "lan"), ("Wi-Fi", "lan"), ("ProtonVPN", "vpn"), ("Tailscale", "tailscale")], found
    assert found[0]["broadcast"] == "192.168.1.255" and found[1]["broadcast"] == "10.0.255.255"
    assert found[3]["broadcast"] is None and found[3]["ip"] == "100.94.95.26"
    assert interfaces.interface_of("192.168.1.77", found)["name"] == "Ethernet"
    assert interfaces.interface_of("10.0.4.4", found)["name"] == "Wi-Fi"
    assert interfaces.interface_of("8.8.8.8", found) is None and interfaces.interface_of("nope", found) is None
class Plug:
    pass


plug = Plug()
assert not interfaces.refresh_allowed(plug, {"role": "control"}) and not interfaces.refresh_allowed(plug, {})
assert interfaces.refresh_allowed(plug, {"role": "admin"})
assert not interfaces.refresh_allowed(plug, {"role": "admin"})
assert interfaces.refresh_allowed(plug, {"role": "admin"}, every=0)
print("interfaces: ok")
