import { motion } from 'framer-motion';
import type { ReactNode } from 'react';

const ease = [0.2, 0.7, 0.2, 1] as const;
const BASE = import.meta.env.BASE_URL;
const ink = '#1a1d33';
const indigo = '#4338ca';
const paper = '#f8f4ec';
const mint = '#86efac';
const green = '#15803d';

const disp = { fontFamily: "'Bricolage Grotesque', sans-serif", letterSpacing: '-0.03em' };
const mono = { fontFamily: "'JetBrains Mono', monospace" };

function Shell({ children, bg = paper }: { children: ReactNode; bg?: string }) {
  return (
    <motion.div
      className="absolute inset-0 overflow-hidden"
      style={{ background: bg, fontFamily: "'DM Sans', sans-serif", color: ink }}
      initial={{ opacity: 0, scale: 1.04 }}
      animate={{ opacity: 1, scale: 1 }}
      exit={{ opacity: 0, scale: 0.97, filter: 'blur(6px)' }}
      transition={{ duration: 0.6, ease }}
    >
      <div className="absolute inset-0" style={{ backgroundImage: 'radial-gradient(rgba(26,29,51,.08) 1.2px, transparent 1.2px)', backgroundSize: '2.2vw 2.2vw' }} />
      {children}
    </motion.div>
  );
}

const Label = ({ n, t }: { n: string; t: string }) => (
  <motion.div className="absolute" style={{ left: '6vw', top: '6vh', ...mono, fontSize: '1.1vw', color: indigo }}
    initial={{ opacity: 0, x: -20 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: 0.2 }}>
    {n} — {t}
  </motion.div>
);

export function HookScene() {
  const words = 'Getting the answer'.split('');
  return (
    <Shell>
      <div className="absolute inset-0 flex flex-col justify-center" style={{ paddingLeft: '8vw' }}>
        <div style={{ ...disp, fontSize: '7.5vw', fontWeight: 800, lineHeight: 1 }}>
          {words.map((c, i) => (
            <motion.span key={i} initial={{ opacity: 0, y: 30 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.2 + i * 0.04, ease }}>{c}</motion.span>
          ))}
        </div>
        <div className="relative" style={{ ...disp, fontSize: '7.5vw', fontWeight: 800, lineHeight: 1.1, color: indigo, width: 'fit-content' }}>
          <motion.span className="inline-block" initial={{ opacity: 0, y: 40 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 1.3, ease }}>
            isn&rsquo;t understanding.
          </motion.span>
        </div>
        <motion.div style={{ fontSize: '2.2vw', marginTop: '4vh', fontWeight: 500 }} initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 2.4 }}>
          Explaining it is.
        </motion.div>
      </div>
      <motion.div className="absolute inset-y-0 right-0" style={{ background: indigo, width: '100%', transformOrigin: 'right' }}
        initial={{ scaleX: 0 }} animate={{ scaleX: 0 }} exit={{ scaleX: 1 }} transition={{ duration: 0.5 }} />
    </Shell>
  );
}

const solution = ['2w + l = 120', 'A(w) = w(120 − 2w)', "A'(w) = 120 − 4w = 0", 'w = 30 m, l = 60 m'];

export function FindScene() {
  return (
    <Shell>
      <Label n="01" t="Find or upload a problem" />
      <motion.div className="absolute rounded-[2vw] bg-[#fffdf8] shadow-[0_2vw_4vw_rgba(67,56,202,.15)]"
        style={{ left: '6vw', top: '16vh', width: '44vw', padding: '3vw', border: '2px solid #e6dfd0' }}
        initial={{ x: '-60vw', rotate: -4 }} animate={{ x: 0, rotate: -1.5 }} transition={{ duration: 0.9, ease }}>
        <div style={{ ...mono, fontSize: '1vw', color: indigo }}>MATHS · OPTIMISATION</div>
        <div style={{ ...disp, fontSize: '3vw', fontWeight: 800, marginTop: '1vh' }}>The garden fence</div>
        <p style={{ fontSize: '1.6vw', marginTop: '2vh', lineHeight: 1.45 }}>
          120 m of fencing encloses a rectangular garden against a wall. Fence three sides. Maximise the area.
        </p>
        <motion.div className="inline-flex items-center rounded-full" style={{ marginTop: '3vh', padding: '0.7vw 1.4vw', background: '#dcfce7', color: green, fontWeight: 700, fontSize: '1.3vw', gap: '0.6vw' }}
          initial={{ scale: 2.2, opacity: 0, rotate: -8 }} animate={{ scale: 1, opacity: 1, rotate: 0 }} transition={{ delay: 1.4, type: 'spring', stiffness: 300, damping: 16 }}>
          ✓ Transcription confirmed
        </motion.div>
      </motion.div>
      <div className="absolute" style={{ left: '56vw', top: '18vh', width: '38vw' }}>
        <motion.div style={{ ...disp, fontSize: '2.4vw', fontWeight: 700 }} initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 1.8 }}>Worked solution</motion.div>
        {solution.map((s, i) => (
          <motion.div key={s} className="rounded-[1vw]" style={{ ...mono, fontSize: '1.7vw', marginTop: '1.6vh', padding: '1.2vw 1.6vw', background: i === 3 ? indigo : '#efe8db', color: i === 3 ? paper : ink }}
            initial={{ opacity: 0, x: 60 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: 2.2 + i * 0.4, ease }}>
            {s}
          </motion.div>
        ))}
      </div>
    </Shell>
  );
}

const lines = [
  'Let w be the width. Two widths and one length',
  'use all 120 m, so l = 120 − 2w.',
  'The area is a downward parabola, so its single',
  'stationary point is the maximum: w = 30 m.',
];

export function WriteScene() {
  return (
    <Shell>
      <Label n="02" t="Explain the whole solution" />
      <motion.div className="absolute rounded-[2vw] bg-[#fffdf8]" style={{ left: '12vw', right: '12vw', top: '15vh', padding: '3vw', border: `3px solid rgba(67,56,202,.3)` }}
        initial={{ y: '70vh' }} animate={{ y: 0 }} transition={{ duration: 0.8, ease }}>
        <div className="flex items-center justify-between">
          <div style={{ ...disp, fontSize: '3vw', fontWeight: 800 }}>Write your explanation</div>
          <motion.div className="rounded-full" style={{ ...mono, fontSize: '1.1vw', padding: '0.6vw 1.2vw', background: '#e0e7ff', color: indigo }}
            initial={{ opacity: 0, scale: 0.6 }} animate={{ opacity: 1, scale: 1 }} transition={{ delay: 1 }}>
            Private draft · revision 3
          </motion.div>
        </div>
        <div className="rounded-[1.2vw]" style={{ marginTop: '3vh', padding: '2vw', background: paper, minHeight: '28vh', fontSize: '2vw', lineHeight: 1.6 }}>
          {lines.map((l, i) => (
            <motion.div key={i} style={{ overflow: 'hidden', whiteSpace: 'nowrap', width: 'fit-content' }}
              initial={{ clipPath: 'inset(0 100% 0 0)' }} animate={{ clipPath: 'inset(0 0% 0 0)' }} transition={{ delay: 1.2 + i * 0.9, duration: 0.85, ease: 'linear' }}>
              {l}
            </motion.div>
          ))}
        </div>
        <div className="flex" style={{ gap: '1vw', marginTop: '3vh' }}>
          {['Why does this method apply?', 'Why do the steps work?', 'Which assumptions matter?'].map((p, i) => (
            <motion.div key={p} className="rounded-[0.8vw]" style={{ fontSize: '1.3vw', padding: '0.8vw 1.2vw', background: '#eef0ff', color: '#312e81' }}
              initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.6 + i * 0.15 }}>{p}</motion.div>
          ))}
        </div>
      </motion.div>
    </Shell>
  );
}

function Score({ label, d }: { label: string; d: number }) {
  return (
    <motion.div className="rounded-[1.5vw] bg-[#fffdf8]" style={{ padding: '1.8vw 2vw', border: '2px solid #e6dfd0' }}
      initial={{ opacity: 0, y: 50 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: d, ease }}>
      <div style={{ fontSize: '1.3vw', color: '#5b5f78', fontWeight: 600 }}>{label}</div>
      <motion.div style={{ ...disp, fontSize: '5vw', fontWeight: 800, color: indigo }} initial={{ scale: 0.4, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} transition={{ delay: d + 0.35, type: 'spring', stiffness: 260, damping: 14 }}>
        5/5
      </motion.div>
    </motion.div>
  );
}

export function FeedbackScene() {
  return (
    <Shell>
      <Label n="03" t="AI feedback, tied to your exact words" />
      <div className="absolute grid" style={{ left: '6vw', top: '16vh', width: '42vw', gridTemplateColumns: '1fr 1fr', gap: '1.4vw' }}>
        <Score label="Correctness" d={0.4} />
        <Score label="Reasoning" d={0.7} />
        <Score label="Clarity" d={1.0} />
        <motion.div className="rounded-[1.5vw]" style={{ padding: '1.8vw 2vw', background: indigo, color: paper }}
          initial={{ opacity: 0, scale: 0.7 }} animate={{ opacity: 1, scale: 1 }} transition={{ delay: 1.6, type: 'spring', stiffness: 220, damping: 15 }}>
          <div style={{ fontSize: '1.3vw', opacity: 0.8, fontWeight: 600 }}>Combined</div>
          <div style={{ ...disp, fontSize: '5vw', fontWeight: 800 }}>100</div>
        </motion.div>
      </div>
      <motion.div className="absolute rounded-[1.5vw] bg-[#fffdf8]" style={{ left: '52vw', top: '16vh', width: '42vw', padding: '2.4vw', border: '2px solid #e6dfd0' }}
        initial={{ opacity: 0, x: 80 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: 2.0, ease }}>
        <div style={{ ...mono, fontSize: '1vw', color: indigo }}>EVIDENCE · VERBATIM QUOTE</div>
        <p style={{ fontSize: '1.9vw', lineHeight: 1.55, marginTop: '2vh' }}>
          The area is a downward parabola, so{' '}
          <span className="relative">
            <motion.span className="absolute inset-0 rounded" style={{ background: mint, transformOrigin: 'left', zIndex: 0 }}
              initial={{ scaleX: 0 }} animate={{ scaleX: 1 }} transition={{ delay: 2.8, duration: 0.7 }} />
            <span className="relative">its single stationary point is the maximum</span>
          </span>.
        </p>
        <motion.div style={{ marginTop: '2.4vh', fontSize: '1.5vw', color: green, fontWeight: 700 }} initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 3.4 }}>
          Strength: justifies why the critical point is a maximum.
        </motion.div>
      </motion.div>
      <motion.div className="absolute" style={{ left: '6vw', bottom: '7vh', ...mono, fontSize: '1.05vw', color: '#5b5f78' }} initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 2.4 }}>
        One real review on a free-only model: 30 m × 60 m, 1800 m². A tested example, not a general accuracy claim.
      </motion.div>
    </Shell>
  );
}

const gates = ['Saved draft', 'Reviewed', 'Eligible', 'Published'];

export function PublishScene() {
  return (
    <Shell>
      <Label n="04" t="Publish only when it passes" />
      <div className="absolute flex items-center" style={{ left: '6vw', right: '6vw', top: '28vh', gap: '1.2vw' }}>
        {gates.map((g, i) => (
          <motion.div key={g} className="flex-1 rounded-[1.5vw] text-center" style={{ padding: '2.6vw 1vw', background: i === 3 ? green : '#fffdf8', color: i === 3 ? paper : ink, border: '2px solid #e6dfd0' }}
            initial={{ opacity: 0, y: -60, rotate: i % 2 ? 3 : -3 }} animate={{ opacity: 1, y: 0, rotate: 0 }} transition={{ delay: 0.3 + i * 0.5, type: 'spring', stiffness: 260, damping: 18 }}>
            <div style={{ ...mono, fontSize: '1.1vw', opacity: 0.7 }}>GATE {i + 1}</div>
            <div style={{ ...disp, fontSize: '2.6vw', fontWeight: 800, marginTop: '1vh' }}>{g}</div>
            <div style={{ fontSize: '2.4vw', marginTop: '1vh', color: i === 3 ? mint : green }}>✓</div>
          </motion.div>
        ))}
      </div>
      <div className="absolute flex" style={{ left: '6vw', bottom: '14vh', gap: '1.4vw' }}>
        {['▲ Helpful votes from learners', '★ Learning rewards for real explanations', 'Drafts stay private until you choose'].map((c, i) => (
          <motion.div key={c} className="rounded-full" style={{ fontSize: '1.6vw', fontWeight: 600, padding: '1vw 2vw', background: i === 2 ? '#efe8db' : '#e0e7ff', color: i === 2 ? ink : '#312e81' }}
            initial={{ opacity: 0, y: 30 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 2.6 + i * 0.3, ease }}>{c}</motion.div>
        ))}
      </div>
    </Shell>
  );
}

export function OutroScene() {
  return (
    <Shell bg={indigo}>
      <div className="absolute inset-0 flex flex-col items-center justify-center" style={{ color: paper }}>
        <motion.img src={`${BASE}images/logo.svg`} alt="" style={{ width: '10vw', borderRadius: '2.6vw', boxShadow: '0 0 0 0.4vw rgba(248,244,236,.25)' }}
          initial={{ scale: 0, rotate: -20 }} animate={{ scale: 1, rotate: 0 }} transition={{ type: 'spring', stiffness: 200, damping: 14, delay: 0.2 }} />
        <motion.div style={{ ...disp, fontSize: '8vw', fontWeight: 800, marginTop: '3vh' }} initial={{ opacity: 0, y: 40 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.7, ease }}>
          ExplainIt
        </motion.div>
        <motion.div style={{ fontSize: '2.4vw', marginTop: '1vh' }} initial={{ opacity: 0 }} animate={{ opacity: 0.9 }} transition={{ delay: 1.3 }}>
          Understand it by <span style={{ color: mint, fontWeight: 700 }}>explaining it.</span>
        </motion.div>
      </div>
    </Shell>
  );
}
