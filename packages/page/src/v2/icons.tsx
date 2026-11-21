/** @aiPurpose Supply small consistent line icons for the page tool without an extra runtime or font. */
const paths = {
	target:
		"M12 3v3m0 12v3M3 12h3m12 0h3M7 7a7 7 0 1 1 0 10A7 7 0 0 1 7 7m3 5a2 2 0 1 0 4 0 2 2 0 0 0-4 0",
	feedback: "M4 4h16v12H9l-5 4V4m4 5h8m-8 3h5",
	search: "m16 16 5 5M3 10a7 7 0 1 0 14 0 7 7 0 0 0-14 0",
	check: "m5 12 4 4L19 6",
	close: "m6 6 12 12M18 6 6 18",
	chevron: "m8 5 7 7-7 7",
	box: "m12 3 9 5v9l-9 5-9-5V8l9-5m0 9v10M3 8l9 4 9-4",
	clock: "M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18m0 4v5l4 2",
	eye: "M2 12s4-7 10-7 10 7 10 7-4 7-10 7-10-7-10-7m7 0a3 3 0 1 0 6 0 3 3 0 0 0-6 0",
	settings: "M4 7h16M4 17h16M8 4v6m8 4v6",
	down: "m6 9 6 6 6-6",
	send: "m3 3 19 9-19 9 4-9-4-9m4 9h15",
	bug: "M8 8h8v8a4 4 0 0 1-8 0V8m2-3h4M4 9l4 2m8 0 4-2M3 15h5m8 0h5M5 21l4-3m6 0 4 3",
	spark: "m12 3 2.5 6.5L21 12l-6.5 2.5L12 21l-2.5-6.5L3 12l6.5-2.5L12 3",
	question:
		"M9 8a3 3 0 1 1 5 2c-2 1-2 2-2 3m0 3v1M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20",
	camera: "M3 7h4l2-3h6l2 3h4v13H3V7m5 6a4 4 0 1 0 8 0 4 4 0 0 0-8 0",
	activity: "M2 12h5l3-8 4 16 3-8h5",
	play: "m7 3 14 9-14 9V3",
	pause: "M7 4v16M17 4v16",
	stop: "M5 5h14v14H5V5",
	copy: "M8 8h12v13H8V8m8-3V2H3v14h2",
	refresh: "M20 7V2m0 5h-5m5 0a9 9 0 1 0 1 9",
	grip: "M8 5h.1M16 5h.1M8 12h.1M16 12h.1M8 19h.1M16 19h.1",
	arrow: "M4 12h16m-6-6 6 6-6 6",
} as const;
/** @aiPurpose Render a decorative icon alongside an accessible label. @aiUsage Parent buttons provide names; icons never carry state alone. */
export function Icon({
	name,
	size = 18,
}: {
	name: keyof typeof paths;
	size?: number;
}) {
	return (
		<svg
			aria-hidden="true"
			width={size}
			height={size}
			viewBox="0 0 24 24"
			fill="none"
			stroke="currentColor"
			strokeWidth="1.7"
			strokeLinecap="round"
			strokeLinejoin="round"
		>
			<path d={paths[name]} />
		</svg>
	);
}
