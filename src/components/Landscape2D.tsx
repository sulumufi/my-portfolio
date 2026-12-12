/*
 * The 2D map's ground, in a calm modern map style: flat soft land, gentle parks and water,
 * faint streets and a couple of main roads. No texture, no clutter, so the metro lines lead.
 * Coordinates are whole numbers, so server and client render identical SVG.
 */

// faint street grid, slightly irregular, with gaps like a real city
const STREETS: string[] = [];
const MINOR: string[] = [];
{
  let seed = 31;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const X0 = -400, X1 = 1840, Y0 = 200, Y1 = 1560, STEP = 64;
  for (let x = X0; x <= X1; x += STEP) {
    const ox = Math.round((rnd() - 0.5) * 10);
    for (let y = Y0; y < Y1; y += STEP * 2) if (rnd() > 0.18) (rnd() < 0.3 ? STREETS : MINOR).push(`M${x + ox} ${y}V${y + STEP * 2}`);
  }
  for (let y = Y0; y <= Y1; y += STEP) {
    const oy = Math.round((rnd() - 0.5) * 10);
    for (let x = X0; x < X1; x += STEP * 2) if (rnd() > 0.18) (rnd() < 0.3 ? STREETS : MINOR).push(`M${x} ${y + oy}H${x + STEP * 2}`);
  }
}

// soft green areas: parks and woods, drawn as rounded blobs
const GREENS = [
  "M-120 300 C 40 250 180 330 160 430 C 140 520 -40 540 -110 470 C -170 410 -190 330 -120 300Z",
  "M1460 330 C 1580 300 1720 360 1700 460 C 1680 560 1520 560 1460 500 C 1410 450 1400 360 1460 330Z",
  "M560 1180 C 660 1150 780 1190 770 1250 C 760 1310 620 1320 570 1290 C 520 1260 510 1200 560 1180Z",
  "M1380 1080 C 1480 1050 1600 1110 1580 1200 C 1560 1280 1440 1290 1390 1240 C 1340 1190 1330 1110 1380 1080Z",
  "M-200 900 C -100 860 20 900 30 980 C 40 1060 -100 1090 -170 1050 C -230 1010 -260 930 -200 900Z",
  "M680 610 C 740 595 800 615 795 650 C 790 685 720 690 690 675 C 660 660 650 620 680 610Z",
];

export default function Landscape2D() {
  return (
    <g className="land2d" aria-hidden="true">
      {/* land */}
      <rect x={-2400} y={-1400} width={6400} height={4600} fill="#EEF2E6" />
      {GREENS.map((d, i) => (
        <path key={i} d={d} fill="#DDEBCF" />
      ))}

      {/* streets: minor, then main, then two arterial roads */}
      <path d={MINOR.join("")} stroke="#FFFFFF" strokeWidth={2} strokeOpacity={0.75} fill="none" />
      <path d={STREETS.join("")} stroke="#FFFFFF" strokeWidth={4} strokeOpacity={0.9} fill="none" />
      <g fill="none" strokeLinecap="round">
        <path d="M-400 760 C 200 720 600 800 1000 740 S 1600 700 1900 760" stroke="#E6E1D3" strokeWidth={11} />
        <path d="M-400 760 C 200 720 600 800 1000 740 S 1600 700 1900 760" stroke="#FBF6E6" strokeWidth={8} />
        <path d="M1080 200 C 1060 500 1180 800 1120 1100 S 1080 1400 1110 1600" stroke="#E6E1D3" strokeWidth={11} />
        <path d="M1080 200 C 1060 500 1180 800 1120 1100 S 1080 1400 1110 1600" stroke="#FBF6E6" strokeWidth={8} />
      </g>

      {/* Lake of Learnings */}
      <path
        d="M330 935 C 330 895 385 880 430 884 C 480 888 520 905 516 940 C 512 978 470 992 420 990 C 365 988 330 972 330 935Z"
        fill="#C4DFEC"
        stroke="#AFD2E3"
        strokeWidth={2}
      />

      {/* Uptime Park */}
      <path
        d="M824 930 C 830 890 900 872 960 880 C 1020 888 1046 915 1040 950 C 1034 990 960 1004 900 998 C 845 992 818 968 824 930Z"
        fill="#D2E7C2"
      />
      <path d="M840 948 C 890 930 960 960 1028 934" stroke="#FFFFFF" strokeWidth={3} strokeOpacity={0.85} fill="none" strokeLinecap="round" />
    </g>
  );
}
