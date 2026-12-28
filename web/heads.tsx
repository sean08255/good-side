import type { ReactNode } from 'react';
import { STYLES } from '../shared/types.ts';

/* The haircut poster. Every head is drawn from the same parts, like the numbered posters on a barbershop wall. */

interface Look { skin: string; hair: string; back?: ReactNode; sides?: 'fade' | 'short' | 'none'; top: ReactNode; shine?: string[]; face?: 'smile' | 'calm' | 'grin'; brow?: number; beard?: 'full' | 'moustache' | 'stubble'; glasses?: boolean }
const INK = '#13203D', BLACK = '#1C1A22', BROWN = '#4A2A1C';

// Hair beside the ears. "fade" goes from skin to hair, "short" is clipped all the way down.
const SIDES = 'M29 72 C27 50 31 34 43 27 L46 36 C38 43 33 56 32.500 74 Z M91 72 C93 50 89 34 77 27 L74 36 C82 43 87 56 87.500 74 Z';

const LOOKS: Look[] = [
  { skin: '#C98A5E', hair: BLACK, sides: 'none', face: 'smile', beard: 'stubble', top: <path d="M29.500 66 C26 34 42 21 60 21 C78 21 94 34 90.500 66 L87.500 62 C86 50 82 45 75 43.500 C65 41.500 55 41.500 45 43.500 C38 45 34 50 32.500 62 Z" fill="#4A3630" /> },
  { skin: '#E0A878', hair: BLACK, sides: 'fade', face: 'grin', top: <path d="M35 47 C31 34 34 22 41 18 L44 13 L48 16 L52 11 L56 15 L60 10.500 L64 15 L68 11 L72 16 L76 13 L79 18 C86 22 89 34 85 47 C80 42 73 40.500 60 40.500 C47 40.500 40 42 35 47 Z" /> },
  { skin: '#D39A6A', hair: BROWN, sides: 'short', face: 'calm', glasses: true, top: <path d="M33 50 C28 31 34 17 47 13 C62 7 82 11 88 24 C92 33 90 43 87 51 C85 43 81 38 73 37 C62 38 50 36 43 29 C42 37 38 43 33 50 Z" />, shine: ['M47 26 C55 32 68 33 80 31', 'M50 20 C60 25 72 26 83 24'] },
  { skin: '#E3AE80', hair: BLACK, sides: 'fade', face: 'smile', top: <path d="M35 48 C29 38 28 24 34 14 C40 3 60 -2 77 3 C91 7 94 22 89 33 C87 40 86 44 85 48 C81 41 76 38 68 37 C57 36 44 37 35 48 Z" />, shine: ['M41 30 C45 17 58 10 78 12', 'M49 32 C53 23 64 18 82 20', 'M59 33 C63 28 72 26 84 27'] },
  { skin: '#B9774B', hair: BLACK, sides: 'fade', face: 'calm', beard: 'full', top: <path d="M34 49 C28 34 34 17 48 13 C56 10.500 66 10.500 73 13 C87 17 92 34 86 49 C83 40 77 35 60 35 C43 35 37 40 34 49 Z" />, shine: ['M45 33 C44 25 47 19 52 15', 'M55 32 C54 24 55 18 57 13.500', 'M65 32 C66 24 65 18 63 13.500', 'M75 33 C76 25 73 19 68 15'] },
  { skin: '#DDA373', hair: BROWN, sides: 'fade', face: 'grin', top: <path d="M34 50 C28 33 36 16 60 16 C84 16 92 33 86 50 L83 47 L80 52 L76 48 L72 53 L67 49 L62 54 L57 49 L52 53 L48 48 L44 52 L40 47 L37 51 Z" />, shine: ['M48 24 L45 38', 'M58 22 L57 38', 'M69 23 L71 38'] },
  { skin: '#EBBB90', hair: BLACK, sides: 'none', face: 'calm', back: <path d="M28 84 C22 50 30 22 60 21 C90 22 98 50 92 84 L85 88 L85 50 L35 50 L35 88 Z" />, top: <path d="M24 77 C17 40 33 13 60 13 C87 13 103 40 96 77 C91 74 87 65 84 57 C76 55 67 47 62 33 C58 47 47 56 36 58 C33 65 29 74 24 77 Z" />, shine: ['M58 27 C53 40 45 48 36 51', 'M66 27 C70 39 77 47 85 50'] },
  { skin: '#9C5F3A', hair: BLACK, sides: 'fade', face: 'smile', top: <g>{[[38, 40, 8], [36, 29, 9], [43, 19, 9], [54, 13, 9.500], [66, 13, 9.500], [77, 19, 9], [84, 29, 9], [82, 40, 8], [49, 33, 9], [60, 28, 11], [71, 33, 9], [60, 38, 7]].map(([x, y, r]) => <circle key={`${x}${y}`} cx={x} cy={y} r={r} />)}</g>, shine: ['M40 27 a5 5 0 0 1 8 -3', 'M55 18 a5 5 0 0 1 8 -2', 'M69 22 a5 5 0 0 1 8 0', 'M50 34 a5 5 0 0 1 8 -2', 'M65 33 a5 5 0 0 1 8 0'] },
  { skin: '#D8A070', hair: BROWN, sides: 'short', face: 'grin', beard: 'moustache', back: <path d="M31 62 C22 84 24 104 18 119 L30 115 L33 124 L42 116 L78 116 L87 124 L90 115 L102 119 C96 104 98 84 89 62 Z" />, top: <path d="M32 53 C25 34 36 13 61 12 C85 12 95 33 88 53 L84 45 L79 50 L74 42 L67 48 L61 41 L54 48 L47 42 L42 50 L37 45 Z" />, shine: ['M50 21 C45 27 43 32 43 38', 'M62 19 C60 26 60 31 61 36', 'M74 21 C78 27 79 32 79 38'] },
];

const dots = (id: string, hair: string) => (
  <defs>
    <linearGradient id={`${id}g`} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor={hair} /><stop offset=".3" stopColor={hair} stopOpacity=".85" /><stop offset=".95" stopColor={hair} stopOpacity=".05" /></linearGradient>
  </defs>
);

function Face({ look }: { look: Look }) {
  const line = { fill: 'none', stroke: INK, strokeWidth: 2.200, strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const };
  return (
    <>
      {look.beard === 'full' && <path d="M33.500 68 C34 78 36 82 41 82 C47 82 52 80 60 80 C68 80 73 82 79 82 C84 82 86 78 86.500 68 C89 92 78 114 60 114 C42 114 31 92 33.500 68 Z" fill={look.hair} />}
      {look.beard === 'stubble' && <path d="M32.700 72 C34 79 37 83 42 83 C48 83 52 80.500 60 80.500 C68 80.500 72 83 78 83 C83 83 86 79 87.300 72 L87 82 C85.500 99 73 113 60 113 C47 113 34.500 99 33 82 Z" fill={look.hair} opacity=".17" />}
      <path d="M41 58 C44 55.500 49 55.500 52 57 M68 57 C71 55.500 76 55.500 79 58" {...line} strokeWidth="2.800" stroke={look.hair} />
      <circle cx="47" cy="66" r="2.300" fill={INK} /><circle cx="73" cy="66" r="2.300" fill={INK} />
      <path d="M60 66 C59 71 57 74 57.500 76 C58.500 77.500 61.500 77.500 62.500 76.500" {...line} strokeWidth="1.900" strokeOpacity=".65" />
      {look.beard === 'moustache' && <path d="M60 81.500 C55 79 48 81 45 87 C51 87.500 56 87 60 85 C64 87 69 87.500 75 87 C72 81 65 79 60 81.500 Z" fill={look.hair} />}
      {look.beard === 'full' ? <path d="M53 90 C57 93 63 93 67 90" {...line} stroke="#E9C9B0" />
        : look.face === 'grin' ? <path d="M50 88 C55 91 65 91 70 88 C68 96 52 96 50 88 Z" fill="#FFFDF6" stroke={INK} strokeWidth="2" strokeLinejoin="round" />
        : look.face === 'smile' ? <path d="M51 89 C56 94 64 94 69 89" {...line} /> : <path d="M53 91 C57 92 63 92 67 90.500" {...line} />}
      {look.glasses && <g {...line} strokeWidth="2"><circle cx="47" cy="66" r="8.500" /><circle cx="73" cy="66" r="8.500" /><path d="M55.500 65 C58 63 62 63 64.500 65 M38.500 65 L32 63 M81.500 65 L88 63" /></g>}
    </>
  );
}

/** One head. `n` is the haircut's number on the poster, starting from 1. */
export function Head({ n, label = false }: { n: number; label?: boolean }) {
  const look = LOOKS[n - 1]!, id = `h${n}`;
  return (
    <svg className="head" viewBox="0 -8 120 150" {...(label ? { role: 'img', 'aria-label': STYLES[n - 1] } : { 'aria-hidden': true })}>
      {dots(id, look.hair)}
      <g fill={look.hair}>{look.back}</g>
      <path d="M48 98 L48 126 L72 126 L72 98 Z" fill={look.skin} /><path d="M48 106 C53 114 67 114 72 106 L72 112 C66 120 54 120 48 112 Z" fill={INK} opacity=".2" />
      <path d="M4 142 C6 128 20 122 44 118 C50 126 70 126 76 118 C100 122 114 128 116 142 Z" fill="#FFFDF6" />
      <path d="M25 142 L31 121.500 M43 142 L44.500 121 M60 142 L60 124.500 M77 142 L75.500 121 M95 142 L89 121.500" stroke="#B3202C" strokeWidth="2.500" fill="none" />
      <path d="M42 116.500 C50 126.500 70 126.500 78 116.500 L79.500 121 C70 131 50 131 40.500 121 Z" fill={INK} />
      <path d="M32 63 C26 60 23.500 66 25.500 73 C27 79.500 31 81.500 34 79 Z M88 63 C94 60 96.500 66 94.500 73 C93 79.500 89 81.500 86 79 Z" fill={look.skin} /><path d="M29 67 C28 71 29.500 74 31 75.500 M91 67 C92 71 90.500 74 89 75.500" fill="none" stroke={INK} strokeOpacity=".4" strokeWidth="1.600" strokeLinecap="round" />
      <path d="M32 58 C32 36 44 26 60 26 C76 26 88 36 88 58 L87 82 C85.500 99 73 113 60 113 C47 113 34.500 99 33 82 Z" fill={look.skin} />
      {look.sides !== 'none' && <path d={SIDES} fill={look.sides === 'fade' ? `url(#${id}g)` : look.hair} fillOpacity={look.sides === 'short' ? .8 : 1} />}
      <Face look={look} />
      <g fill={look.hair}>{look.top}</g>
      {look.shine?.map((d) => <path key={d} d={d} fill="none" stroke="#FFFDF6" strokeOpacity=".34" strokeWidth="2" strokeLinecap="round" />)}
    </svg>
  );
}
