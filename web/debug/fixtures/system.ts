import type { MakeFixture } from "../fixture";
const make: MakeFixture = () => {
	const gpu = (i: number, name: string) => ({
		name,
		gpu: 35 + i * 30,
		vram_used: 6.4 + i * 2,
		vram_total: i ? 8 : 16,
		vram: Math.round(((6.4 + i * 2) / (i ? 8 : 16)) * 100),
		gpu_temp: 58 + i * 12,
		gpu_fan: 40 + i * 25,
	});
	const nics = (n: number, long: boolean) =>
		Object.fromEntries(
			Array.from({ length: n }, (_, i) => {
				const name = long ? `Ethernet adapter with an extremely long connection name ${"Verylongunbrokenword".repeat(3)} ${i}` : ["Ethernet", "Wi-Fi", "Tailscale", "vEthernet (WSL)", "Loopback"][i % 5] + (i > 4 ? ` ${i}` : "");
				return [`nic${i}`, { name, down: 120.5 / (i + 1), up: 18.2 / (i + 1) }];
			}),
		);
	const drives = (n: number, long: boolean) =>
		Array.from({ length: n }, (_, i) => ({
			name: i === 0 ? "C:" : long ? `${String.fromCharCode(68 + (i % 20))}:${"Verylongvolumelabel".repeat(3)}${i}` : `${String.fromCharCode(68 + i)}:`,
			percent: i === 0 ? 91 : 20 + ((i * 17) % 70),
			used: i === 0 ? 910 : 200 + i * 40,
			total: i === 0 ? 1000 : 2000,
			system: i === 0,
		}));
	const build = (d: ReturnType<typeof drives>, g: ReturnType<typeof gpu>[], n: ReturnType<typeof nics>, batteries: number) => ({
		system: {
			cpu: 37,
			ram: 62,
			ram_used: 19.8,
			ram_total: 32,
			disk: d[0].percent,
			net_down: 245.3,
			net_up: 32.1,
			disks: d,
			drive: Object.fromEntries(d.map((x) => [x.name.replace(/\W/g, "").toLowerCase() || "root", { percent: x.percent, used: x.used, total: x.total }])),
			nic: n,
			swap: 18,
			processes: 312,
			cores: 16,
			uptime: "3 h 42 min",
			cpu_temp: 61,
			fan_rpm: 1480,
			...g[0],
			gpus: g,
			card: Object.fromEntries(g.map((x, i) => [String(i + 1), x])),
			profile_launches: [],
		},
		battery: {
			list: Array.from({ length: batteries }, (_, i) => ({
				name: ["Keyboard", "Mouse", "Headset", "Controller"][i % 4] + (i > 3 ? ` ${i}` : ""),
				level: [88, 15, 52, 100][i % 4],
				charging: i % 4 === 3,
				offline: i % 5 === 4,
				icon: "battery",
			})),
		},
	});
	return {
		state: build(drives(3, false), [gpu(0, "NVIDIA GeForce RTX 4080"), gpu(1, "AMD Radeon RX 7600")], nics(3, false), 4),
		long: {
			...build(drives(20, true), [gpu(0, "NVIDIA GeForce RTX 4090 Super Founders Edition with an exceptionally long marketing name"), gpu(1, "AMD Radeon"), gpu(2, "Intel Arc")], nics(12, true), 12),
		},
		empty: {
			system: { cpu: 0, ram: 0, ram_used: 0, ram_total: 0, disk: 0, net_down: 0, net_up: 0, disks: [], drive: {}, nic: {}, swap: 0, processes: 0, cores: 1, uptime: "", profile_launches: [] },
			battery: { list: [] },
		},
		routes: {},
		widgets: {
			rings: { metrics: ["cpu", "ram", "gpu", "vram", "disk"] },
			"system.stats": { metrics: ["cpu", "ram", "gpu", "vram", "net", "swap"] },
		},
	};
};
export default make;
