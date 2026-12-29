// Most recent starts first. Keep degree dates at year precision.
const roles = [
  {
    organization: 'NYU K-12 STEM',
    start: '2026-06', end: '2026-07',
    role: 'XR Program Co-Facilitator',
    tag: 'nyu-k12-stem',
    kinds: ['teaching'],
  },
  {
    organization: 'NYU Tandon MakerSpace',
    start: '2025-09',
    role: 'Design Lab Coordinator',
    tag: 'nyu-makerspace',
    kinds: ['work'],
  },
  {
    organization: 'NYU ITP',
    start: '2025',
    role: 'MPS in Interactive Telecommunications, expected 2027',
    tag: 'nyu-itp',
    kinds: ['study'],
  },
  {
    organization: 'BITS Design School',
    start: '2024-07', end: '2025-07',
    role: 'Academic Fellow',
    tag: 'bits-design-school',
    kinds: ['work', 'teaching'],
  },
  {
    organization: 'Cloudworx Studio',
    start: '2023-05', end: '2024-07',
    role: 'Frontend and Three.js Developer',
    tag: 'cloudworx-studio',
    kinds: ['work'],
  },
  {
    organization: 'Srishti Manipal',
    start: '2022-11', end: '2024-04',
    role: 'Guest Faculty',
    tag: 'srishti',
    kinds: ['teaching'],
  },
  {
    organization: 'Conscious Circle',
    start: '2022-06', end: '2022-12',
    role: 'Interaction Designer and Developer',
    tag: 'conscious-circle',
    kinds: ['work'],
  },
  {
    organization: 'Hoansi Studios',
    start: '2021-02', end: '2021-06',
    role: 'Developer Intern',
    tag: 'hoansi-studios',
    kinds: ['work'],
  },
  {
    organization: 'Srishti Institute',
    start: '2018', end: '2022',
    role: 'BDes in Creative and Applied Computation',
    tag: 'srishti',
    kinds: ['study'],
  },
];

export const tracks = ['study', 'work', 'teaching'];
const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

function formatDate(date) {
  if (!date) return 'Present';
  const [year, month] = date.split('-');
  return month ? months[Number(month) - 1] + ' ' + year : year;
}

function dateRange({ start, end }) {
  const sameYear = end && start.slice(0, 4) === end.slice(0, 4);
  const from = sameYear && start.length > 4 ? months[Number(start.slice(5)) - 1] : formatDate(start);
  return from + '–' + formatDate(end);
}

// Only split the path when two roles demonstrably overlap. A handoff in
// the same month, or the same year for a degree, isn't enough to tell.
function stillActive({ end }, start) {
  if (!end) return true;
  const precision = Math.min(end.length, start.length);
  return end.slice(0, precision) > start.slice(0, precision);
}

function lanes(entries) {
  // One path per role. A teaching fellowship is still a single appointment.
  return entries.map(entry => tracks.indexOf(entry.kinds[0]));
}

function nearest(options, lane) {
  return options.reduce((best, next) =>
    Math.abs(next - lane) < Math.abs(best - lane) ? next : best, options[0]);
}

// Each row draws half the connection to its neighbors. Continuing roles
// stay straight, with new and ending branches joining the nearest path.
const active = roles.map((role, i) => [
  role, ...roles.slice(i + 1).filter(older => stillActive(older, role.start)),
]);
const above = active.map((group, i) => {
  if (!i) return lanes(group.filter(entry => !entry.end));
  const shared = group.filter(entry => active[i - 1].includes(entry));
  return shared.length ? lanes(shared) : [tracks.indexOf(roles[i].kinds[0])];
});

export const timeline = roles.map((entry, i) => ({
  ...entry,
  dates: dateRange(entry),
  alongside: active[i].slice(1).map(role => ({
    organization: role.organization,
    kind: role.kinds[0],
    // Only add an end date when the overlap ended before this role did.
    through: role.end && stillActive(entry, role.end) ? formatDate(role.end) : null,
  })),
  branches: lanes(active[i]).map(lane => ({
    lane,
    kind: tracks[lane],
    marker: entry.kinds[0] === tracks[lane],
    above: nearest(above[i], lane),
    below: nearest(above[i + 1] ?? [], lane),
  })),
}));
