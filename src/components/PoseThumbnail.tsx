import type { PoseTemplate } from '../ai/poseTemplates'

interface PoseThumbnailProps {
  template: PoseTemplate
  active: boolean
  locked?: boolean
  onSelect: () => void
}

/**
 * Clean, LABEL-FREE pose wireframe thumbnail card.
 * Renders pure SVG line-art outlines on a dark navy surface with a cyan border when active
 * (or soft green when alignment lock is achieved). Zero text beneath the card.
 */
export function PoseThumbnail({ template, active, locked = false, onSelect }: PoseThumbnailProps) {
  const stroke = active ? (locked ? '#34D399' : '#38BDF8') : '#94A3B8'
  const borderClass = active
    ? locked
      ? 'border-[#34D399] bg-[#142038] shadow-[0_0_14px_rgba(52,211,153,0.32)]'
      : 'border-[#38BDF8] bg-[#142038] shadow-[0_0_14px_rgba(56,189,248,0.28)]'
    : 'border-white/10 bg-[#0E172A]/85 hover:border-[#38BDF8]/40'

  // Convert normalized [0..1] template path commands into 0..100 SVG viewBox coordinates
  const scalePath = (d: string) =>
    d
      .trim()
      .split(/\s+/)
      .map((tok) => {
        if (tok === 'M' || tok === 'L' || tok === 'Q' || tok === 'C') return tok
        const n = parseFloat(tok)
        return Number.isNaN(n) ? tok : (n * 100).toFixed(1)
      })
      .join(' ')

  return (
    <button
      type="button"
      onClick={onSelect}
      aria-label={template.accessibleName}
      aria-pressed={active}
      className={`group relative flex h-[54px] w-[46px] shrink-0 items-center justify-center rounded-xl border transition-all duration-200 active:scale-95 ${borderClass}`}
    >
      <svg
        viewBox="0 0 100 100"
        className="h-11 w-10"
        fill="none"
        aria-hidden="true"
      >
        {/* Dotted center axis */}
        {template.dottedAxes.map(([p1, p2], idx) => (
          <line
            key={idx}
            x1={p1.x * 100}
            y1={p1.y * 100}
            x2={p2.x * 100}
            y2={p2.y * 100}
            stroke={stroke}
            strokeOpacity={active ? 0.35 : 0.18}
            strokeWidth="1.5"
            strokeDasharray="3 4"
          />
        ))}

        {/* Optional table guide line */}
        {template.guideLine && (
          <line
            x1={template.guideLine.x1 * 100}
            y1={template.guideLine.y1 * 100}
            x2={template.guideLine.x2 * 100}
            y2={template.guideLine.y2 * 100}
            stroke={stroke}
            strokeOpacity={active ? 0.55 : 0.32}
            strokeWidth="1.8"
            strokeDasharray="4 3"
          />
        )}

        {/* Head oval */}
        <ellipse
          cx={template.head.cx * 100}
          cy={template.head.cy * 100}
          rx={template.head.rx * 100}
          ry={template.head.ry * 100}
          transform={`rotate(${template.head.tiltDeg} ${template.head.cx * 100} ${template.head.cy * 100})`}
          stroke={stroke}
          strokeWidth={active ? 3.2 : 2.6}
          strokeOpacity={active ? 1 : 0.72}
        />

        {/* Silhouette contour curves */}
        {template.silhouettePaths.map((p, idx) => (
          <path
            key={idx}
            d={scalePath(p)}
            stroke={stroke}
            strokeWidth={active ? 2.8 : 2.2}
            strokeLinecap="round"
            strokeLinejoin="round"
            strokeOpacity={active ? 0.95 : 0.65}
          />
        ))}

        {/* Internal skeletal joints */}
        {template.bones.map(([a, b], idx) => {
          const ja = template.joints[a]
          const jb = template.joints[b]
          if (!ja || !jb) return null
          return (
            <line
              key={idx}
              x1={ja.x * 100}
              y1={ja.y * 100}
              x2={jb.x * 100}
              y2={jb.y * 100}
              stroke={stroke}
              strokeWidth="1.6"
              strokeDasharray="2 3"
              strokeOpacity={active ? 0.65 : 0.38}
            />
          )
        })}

        {Object.entries(template.joints).map(([key, pt]) => {
          if (!pt) return null
          return (
            <circle
              key={key}
              cx={pt.x * 100}
              cy={pt.y * 100}
              r={active ? 2.8 : 2.1}
              fill={stroke}
              fillOpacity={active ? 1 : 0.75}
            />
          )
        })}
      </svg>
    </button>
  )
}
