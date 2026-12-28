import React from 'react'

const TABLE_COORDS: Record<number, { x: number; y: number }> = {
  1: { x: 75, y: 65 },
  2: { x: 165, y: 55 },
  3: { x: 255, y: 70 },
  4: { x: 120, y: 125 },
  5: { x: 215, y: 128 },
  6: { x: 305, y: 122 },
  7: { x: 185, y: 175 },
}

export function ParkTableMap({ activeTable }: { activeTable: number | null }): React.JSX.Element {
  return (
    <svg viewBox="0 0 380 215" className="w-full max-w-md rounded-lg border border-zinc-800 bg-emerald-950/40">
      <rect x="10" y="10" width="360" height="195" rx="14" className="fill-emerald-950/60 stroke-emerald-700/50" />
      <path d="M18 110 Q120 95 200 115 T362 105" className="fill-none stroke-sky-500/40 stroke-[6]" />
      {Object.entries(TABLE_COORDS).map(([tableStr, pos]) => {
        const tableNum = Number(tableStr)
        const isCurrent = activeTable === tableNum
        return (
          <g key={tableNum} transform={`translate(${pos.x}, ${pos.y})`}>
            <circle
              r={isCurrent ? 18 : 14}
              className={
                isCurrent
                  ? 'fill-amber-400 stroke-white stroke-2'
                  : 'fill-zinc-900 stroke-zinc-600 stroke-1'
              }
            />
            <text
              textAnchor="middle"
              dominantBaseline="central"
              className={isCurrent ? 'fill-zinc-950 text-[11px] font-bold' : 'fill-zinc-300 text-[10px] font-semibold'}
            >
              T{tableNum}
            </text>
          </g>
        )
      })}
    </svg>
  )
}