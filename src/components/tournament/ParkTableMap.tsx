import React, { useId, useState } from 'react'

export type PlayerColor = 'white' | 'black'

export interface ParkTableMapProps {
  activeTable: number | null
  onSelectTable?: (table: number) => void
  playerColor?: PlayerColor
  onChangePlayerColor?: (color: PlayerColor) => void
  enabledTempBoards?: number[]
  canToggleTempBoards?: boolean
  onToggleTempBoard?: (table: 8 | 9, enabled: boolean) => void
  showControls?: boolean
  showCard?: boolean
  className?: string
}

interface BoardConfig {
  id: number
  location: string
  isTemp: boolean
  transform: string
  rotation: number
  size: 'sm' | 'md' | 'lg'
}

const BOARD_CONFIGS: Record<number, BoardConfig> = {
  1: { id: 1, location: 'Linksonder bij de bank', isTemp: false, transform: 'translate(100, 390) rotate(12)', rotation: 12, size: 'md' },
  2: { id: 2, location: 'Linksboven naast de prullenbak', isTemp: false, transform: 'translate(290, 120) rotate(-18)', rotation: -18, size: 'md' },
  3: { id: 3, location: 'Midden-boven langs de boog', isTemp: false, transform: 'translate(390, 68) rotate(-5)', rotation: -5, size: 'md' },
  4: { id: 4, location: 'Rechtsboven langs de boog', isTemp: false, transform: 'translate(505, 76) rotate(12)', rotation: 12, size: 'md' },
  5: { id: 5, location: 'Rechts-midden langs de boog', isTemp: false, transform: 'translate(585, 165) rotate(8)', rotation: 8, size: 'md' },
  6: { id: 6, location: 'Rechtsonder aan het pad', isTemp: false, transform: 'translate(605, 290)', rotation: 0, size: 'md' },
  7: { id: 7, location: 'In het midden (perk)', isTemp: false, transform: 'translate(405, 240) rotate(-32)', rotation: -32, size: 'lg' },
  8: { id: 8, location: 'Links aan de bank', isTemp: true, transform: 'translate(118, 315) rotate(-63)', rotation: -63, size: 'sm' },
  9: { id: 9, location: 'Rechts aan de bank', isTemp: true, transform: 'translate(182, 205) rotate(-63)', rotation: -63, size: 'sm' },
}

const FIXED_BOARDS = [1, 2, 3, 4, 5, 6, 7]

export function ParkTableMap({
  activeTable,
  onSelectTable,
  playerColor: controlledColor,
  onChangePlayerColor,
  enabledTempBoards = [],
  canToggleTempBoards = false,
  onToggleTempBoard,
  showControls = false,
  showCard = false,
  className = '',
}: ParkTableMapProps): React.JSX.Element {
  const uid = useId().replace(/:/g, '')
  const glowFilterId = `glow-active-${uid}`
  const chessPatternId = `chess-pattern-${uid}`

  const [internalColor, setInternalColor] = useState<PlayerColor>('white')
  const playerColor = controlledColor ?? internalColor

  const board8Enabled = enabledTempBoards.includes(8)
  const board9Enabled = enabledTempBoards.includes(9)

  const activeBoardNumbers = [
    ...FIXED_BOARDS,
    ...(board8Enabled ? [8] : []),
    ...(board9Enabled ? [9] : []),
  ]

  const currentBoardNum =
    activeTable && activeBoardNumbers.includes(activeTable) ? activeTable : 7
  const currentInfo = BOARD_CONFIGS[currentBoardNum]

  function handleSelect(num: number) {
    if (num === 8 && !board8Enabled) return
    if (num === 9 && !board9Enabled) return
    onSelectTable?.(num)
  }

  function handleColorChange(color: PlayerColor) {
    if (onChangePlayerColor) {
      onChangePlayerColor(color)
    } else {
      setInternalColor(color)
    }
  }

  const showTempToggles = canToggleTempBoards && Boolean(onToggleTempBoard)

  return (
    <div className={`w-full text-slate-50 ${className}`}>
      <style>{`
        @keyframes parkPulseRing {
          0% { transform: scale(1); opacity: 0.75; }
          100% { transform: scale(1.38); opacity: 0; }
        }
        .park-board {
          transition: opacity 0.25s ease;
        }
        .park-board .board-frame {
          fill: #1e293b;
          stroke: #475569;
          stroke-width: 2;
          transition: fill 0.25s ease, stroke 0.25s ease, stroke-width 0.25s ease;
        }
        .park-board.temp-board .board-frame {
          fill: #1c1917;
          stroke: #f59e0b;
          stroke-width: 2.2;
          stroke-dasharray: 4 3;
        }
        .park-board .board-badge {
          fill: #0f1115;
          fill-opacity: 0.9;
          transition: fill 0.25s ease, fill-opacity 0.25s ease;
        }
        .park-board .board-label {
          fill: #f8fafc;
          transition: fill 0.25s ease;
        }
        .park-board.temp-board .board-label {
          fill: #fbbf24;
        }
        .park-board:hover .board-frame {
          stroke: #c084fc;
        }
        .park-board.is-active .board-frame {
          fill: #2e1065;
          stroke: #a855f7;
          stroke-width: 3.5;
          filter: url(#${glowFilterId});
        }
        .park-board.temp-board.is-active .board-frame {
          stroke: #a855f7;
          stroke-dasharray: 4 3;
        }
        .park-board.is-active .board-badge {
          fill: #7e22ce;
          fill-opacity: 1;
        }
        .park-board.is-active .board-label {
          fill: #ffffff;
        }
        .park-pulse-ring {
          opacity: 0;
          pointer-events: none;
          transform-box: view-box;
          transform-origin: 0px 0px;
        }
        .park-board.is-active .park-pulse-ring {
          opacity: 1;
          animation: parkPulseRing 1.8s cubic-bezier(0.215, 0.61, 0.355, 1) infinite;
        }
        .park-board:focus-visible .board-frame {
          stroke: #e9d5ff;
          stroke-width: 4;
        }
        @media (max-width: 639px) {
          .park-board .board-frame, .park-board .park-pulse-ring {
            transform: scale(1.6);
          }
          .park-board .board-number {
            transform: scale(2.7);
          }
          .park-landmark {
            font-size: 24px;
          }
        }
      `}</style>

      {showControls && (
        <>
          <div className="flex items-center justify-between gap-2 mb-3">
            <span className="text-xs font-semibold text-purple-400 uppercase tracking-wider">
              Plattegrond borden
            </span>
            <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium bg-[#1e293b] text-slate-300 border border-slate-700/80">
              {activeBoardNumbers.length} borden actief
            </span>
          </div>

          {showTempToggles && (
            <div className="flex flex-wrap items-center gap-2 mb-3 p-2.5 rounded-xl bg-[#0f1115] border border-slate-800/90">
              <span className="text-xs font-medium text-slate-400 mr-auto">Tijdelijke borden (bank):</span>

              <label className="inline-flex items-center gap-2 cursor-pointer select-none px-2.5 py-1 rounded-lg bg-amber-500/10 border border-amber-500/30 hover:border-amber-400/60 transition-colors">
                <input
                  type="checkbox"
                  checked={board8Enabled}
                  onChange={(e) => onToggleTempBoard?.(8, e.target.checked)}
                  className="sr-only peer"
                />
                <span className="w-7 h-4 bg-slate-700 rounded-full relative transition-colors peer-checked:bg-amber-500 after:content-[''] after:absolute after:top-0.5 after:left-0.5 after:bg-white after:rounded-full after:h-3 after:w-3 after:transition-all peer-checked:after:translate-x-3" />
                <span className="text-xs font-semibold text-amber-300">Bord 8</span>
              </label>

              <label className="inline-flex items-center gap-2 cursor-pointer select-none px-2.5 py-1 rounded-lg bg-amber-500/10 border border-amber-500/30 hover:border-amber-400/60 transition-colors">
                <input
                  type="checkbox"
                  checked={board9Enabled}
                  onChange={(e) => onToggleTempBoard?.(9, e.target.checked)}
                  className="sr-only peer"
                />
                <span className="w-7 h-4 bg-slate-700 rounded-full relative transition-colors peer-checked:bg-amber-500 after:content-[''] after:absolute after:top-0.5 after:left-0.5 after:bg-white after:rounded-full after:h-3 after:w-3 after:transition-all peer-checked:after:translate-x-3" />
                <span className="text-xs font-semibold text-amber-300">Bord 9</span>
              </label>
            </div>
          )}

          {onSelectTable && (
            <div className="flex items-center gap-1.5 overflow-x-auto pb-2 mb-3" role="tablist" aria-label="Kies een schaakbord">
              {activeBoardNumbers.map((num) => {
                const isSelected = num === currentBoardNum
                const isTemp = BOARD_CONFIGS[num].isTemp
                return (
                  <button
                    key={num}
                    type="button"
                    onClick={() => handleSelect(num)}
                    className={`shrink-0 px-3 py-1.5 rounded-xl text-xs font-semibold border transition-all cursor-pointer ${
                      isSelected
                        ? 'bg-purple-600 border-purple-400 text-white shadow-lg shadow-purple-900/40'
                        : isTemp
                          ? 'bg-amber-500/10 border-amber-500/50 border-dashed text-amber-300 hover:border-amber-400'
                          : 'bg-[#1e293b] border-slate-700 text-slate-300 hover:border-slate-500'
                    }`}
                  >
                    Bord {num}
                  </button>
                )
              })}
            </div>
          )}
        </>
      )}

      <div className="relative rounded-2xl overflow-hidden border border-slate-800 bg-[#0f1115] shadow-inner">
        <svg viewBox="0 0 800 480" xmlns="http://www.w3.org/2000/svg" className="w-full h-auto block select-none">
          <defs>
            <filter id={glowFilterId} x="-40%" y="-40%" width="180%" height="180%">
              <feGaussianBlur stdDeviation="6.5" result="blur" />
              <feMerge>
                <feMergeNode in="blur" />
                <feMergeNode in="SourceGraphic" />
              </feMerge>
            </filter>

            <pattern id={chessPatternId} width="8" height="8" patternUnits="userSpaceOnUse">
              <rect width="4" height="4" fill="#cbd5e1" />
              <rect x="4" y="4" width="4" height="4" fill="#cbd5e1" />
              <rect x="4" width="4" height="4" fill="#334155" />
              <rect y="4" width="4" height="4" fill="#334155" />
            </pattern>
          </defs>

          <rect width="800" height="480" fill="#0f1115" />
          <path d="M 10 410 Q 50 40 430 35 Q 720 35 720 410 Z" fill="#18221a" stroke="#263628" strokeWidth="6" />
          <path d="M 170 410 Q 200 135 425 130 Q 530 130 550 340 L 650 340 L 650 410 Z" fill="#161413" />
          <path
            d="M 60 410 C 80 180, 200 65, 430 60 C 610 55, 650 180, 650 340 L 545 340 C 535 200, 500 130, 420 130 C 260 130, 195 215, 175 410 Z"
            fill="#242c35"
            stroke="#334155"
            strokeWidth="2"
          />

          <rect x="0" y="410" width="800" height="70" fill="#1a1f27" />
          <line x1="0" y1="410" x2="800" y2="410" stroke="#334155" strokeWidth="2" />
          <text className="park-landmark" x="400" y="450" textAnchor="middle" fill="#94a3b8" fontFamily="Inter, sans-serif" fontSize="14" fontWeight="600" letterSpacing="2.5">
            WANDELPAD
          </text>

          <g transform="translate(150, 260) rotate(-63)">
            <rect x="-78" y="-22" width="156" height="44" rx="4" fill="#473c33" stroke="#635346" strokeWidth="2" />
            <line x1="-70" y1="-10" x2="70" y2="-10" stroke="#302720" strokeWidth="2" />
            <line x1="-70" y1="0" x2="70" y2="0" stroke="#302720" strokeWidth="2" />
            <line x1="-70" y1="10" x2="70" y2="10" stroke="#302720" strokeWidth="2" />
          </g>
          <text className="park-landmark" x="148" y="264" textAnchor="middle" fill="#cbd5e1" fontFamily="Inter, sans-serif" fontSize="10" fontWeight="600" letterSpacing="1" transform="rotate(-63 148 264)">
            BANK
          </text>

          <g>
            <circle cx="218" cy="150" r="11" fill="#475569" stroke="#94a3b8" strokeWidth="2" />
            <text className="park-landmark" x="218" y="184" textAnchor="middle" fill="#94a3b8" fontFamily="Inter, sans-serif" fontSize="9" fontWeight="600">
              BAK
            </text>
          </g>

          <g transform="translate(295, 305)">
            <circle r="48" fill="#233022" opacity="0.7" />
            <circle cx="-12" cy="-8" r="28" fill="#2c3e2b" opacity="0.8" />
            <circle cx="15" cy="10" r="26" fill="#32472f" opacity="0.75" />
            <circle cx="6" cy="-14" r="18" fill="#405032" opacity="0.6" />
            <text className="park-landmark" y="6" textAnchor="middle" fill="#b6cfb4" fontFamily="Inter, sans-serif" fontSize="10" fontWeight="600" letterSpacing="1">
              BOOM
            </text>
          </g>

          {Object.values(BOARD_CONFIGS).map((board) => {
            if (board.id === 8 && !board8Enabled) return null
            if (board.id === 9 && !board9Enabled) return null

            const isActive = activeTable === board.id
            const frame = board.size === 'lg' ? 48 : board.size === 'sm' ? 40 : 44
            const ring = board.size === 'lg' ? 56 : board.size === 'sm' ? 48 : 52
            const pattern = board.size === 'lg' ? 30 : board.size === 'sm' ? 24 : 28
            const badgeR = board.size === 'lg' ? 12 : board.size === 'sm' ? 10 : 11

            return (
              <g key={board.id} transform={board.transform}>
                <g
                  onClick={() => handleSelect(board.id)}
                  onKeyDown={onSelectTable ? (event) => {
                    if (event.key === 'Enter' || event.key === ' ') {
                      event.preventDefault()
                      handleSelect(board.id)
                    }
                  } : undefined}
                  role={onSelectTable ? 'button' : undefined}
                  tabIndex={onSelectTable ? 0 : undefined}
                  aria-label={onSelectTable ? `Bord ${board.id}` : undefined}
                  aria-pressed={onSelectTable ? isActive : undefined}
                  className={`park-board ${board.isTemp ? 'temp-board' : ''} ${isActive ? 'is-active' : ''} ${onSelectTable ? 'cursor-pointer' : ''}`}
                >
                  {onSelectTable && <circle r="48" fill="transparent" />}
                  <rect
                    className="park-pulse-ring"
                    x={-ring / 2}
                    y={-ring / 2}
                    width={ring}
                    height={ring}
                    rx={board.size === 'lg' ? 9 : 8}
                    fill="none"
                    stroke="#a855f7"
                    strokeWidth="2.5"
                  />
                  <rect
                    className="board-frame"
                    x={-frame / 2}
                    y={-frame / 2}
                    width={frame}
                    height={frame}
                    rx={board.size === 'sm' ? 5 : 6}
                  />
                  <rect
                    x={-pattern / 2}
                    y={-pattern / 2}
                    width={pattern}
                    height={pattern}
                    rx={board.isTemp ? 0 : 1}
                    fill={`url(#${chessPatternId})`}
                    opacity={board.isTemp ? 0.85 : 1}
                  />
                  <g transform={`rotate(${-board.rotation})`}>
                    <g className="board-number">
                      <circle className="board-badge" cx="0" cy="0" r={badgeR} />
                      <text
                        className="board-label"
                        y={board.size === 'sm' ? 4 : 4.5}
                        textAnchor="middle"
                        fontFamily="Inter, sans-serif"
                        fontSize={board.size === 'sm' ? 12 : 13}
                        fontWeight="700"
                      >
                        {board.id}
                      </text>
                    </g>
                  </g>
                </g>
              </g>
            )
          })}
        </svg>
      </div>

      {showCard && (
        <div className="mt-3 space-y-3">
          {onChangePlayerColor && (
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-medium text-slate-400">Jouw speelkleur:</span>
              <div className="inline-flex p-1 rounded-xl bg-[#0f1115] border border-slate-800">
                <button
                  type="button"
                  onClick={() => handleColorChange('white')}
                  className={`flex items-center gap-2 px-3 py-1 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
                    playerColor === 'white'
                      ? 'bg-slate-100 text-slate-900 shadow-sm'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  <span className="w-3 h-3 rounded-full bg-white border border-slate-300" />
                  Wit
                </button>
                <button
                  type="button"
                  onClick={() => handleColorChange('black')}
                  className={`flex items-center gap-2 px-3 py-1 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
                    playerColor === 'black'
                      ? 'bg-neutral-950 text-white border border-slate-500 shadow-sm'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  <span className="w-3 h-3 rounded-full bg-neutral-950 border-2 border-slate-300" />
                  Zwart
                </button>
              </div>
            </div>
          )}

          <div className="flex flex-col gap-2.5">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-3">
                <div
                  className={`w-10 h-10 rounded-xl flex items-center justify-center font-bold text-lg shrink-0 ${
                    currentInfo.isTemp
                      ? 'bg-amber-500/15 border-2 border-dashed border-amber-400 text-amber-300'
                      : 'bg-purple-600/20 border border-purple-500/60 text-purple-200'
                  }`}
                >
                  {currentBoardNum}
                </div>
                <div>
                  <p className="text-sm font-bold text-white leading-tight">Bord {currentBoardNum}</p>
                  <p className="text-xs text-slate-300 mt-0.5">
                    {currentInfo.isTemp ? 'Tijdelijk bord' : 'Vast parkbord'} · {currentInfo.location}
                  </p>
                </div>
              </div>
              <span
                className={`shrink-0 inline-flex items-center px-2 py-0.5 rounded-lg text-xs font-medium border ${
                  currentInfo.isTemp
                    ? 'bg-amber-500/10 border-amber-500/40 text-amber-300'
                    : 'bg-emerald-500/10 border-emerald-500/30 text-emerald-400'
                }`}
              >
                {currentInfo.isTemp ? 'Eigen bord' : 'Vast bord'}
              </span>
            </div>

            <div
              className={`flex items-center justify-between gap-3 px-3 py-2 rounded-xl border ${
                playerColor === 'white'
                  ? 'bg-slate-100/10 border-slate-200/30'
                  : 'bg-neutral-950/90 border-slate-400/50'
              }`}
            >
              <div className="flex items-center gap-2.5">
                <span
                  className={`w-5 h-5 rounded-full shrink-0 border-2 ${
                    playerColor === 'white'
                      ? 'bg-white border-slate-300'
                      : 'bg-neutral-950 border-slate-200'
                  }`}
                />
                <div>
                  <p className="text-xs sm:text-sm font-bold leading-tight">
                    {playerColor === 'white' ? 'Jij speelt Wit' : 'Jij speelt Zwart'}
                  </p>
                  <p className="text-[11px] text-slate-300 leading-tight mt-0.5">
                    {playerColor === 'white' ? 'Jij begint met de eerste zet' : 'Tegenstander doet de eerste zet'}
                  </p>
                </div>
              </div>
              <span
                className={`text-xs font-semibold px-2 py-0.5 rounded-lg border shrink-0 ${
                  playerColor === 'white'
                    ? 'bg-white text-slate-900 border-slate-300'
                    : 'bg-neutral-950 text-slate-100 border-slate-300'
                }`}
              >
                {playerColor === 'white' ? 'Wit · 1e zet' : 'Zwart · 2e zet'}
              </span>
            </div>
          </div>
        </div>
      )}

      {(board8Enabled || board9Enabled) && (
        <div className="mt-3 pt-2.5 border-t border-slate-800/80 flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs text-slate-400">
          <div className="inline-flex items-center gap-1.5">
            <span className="w-3.5 h-3.5 rounded bg-[#1c1917] border-2 border-dashed border-amber-500 inline-block" />
            <span>Gestippeld = tijdelijk eigen bord</span>
          </div>
        </div>
      )}
    </div>
  )
}