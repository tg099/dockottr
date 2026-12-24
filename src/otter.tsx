import { useId } from 'react'
import './otter.css'

export type Mood = 'idle' | 'sad' | 'scooter' | 'checking' | 'done'
export function Otter({ mood = 'idle' }: { mood?: Mood }) {
  const mask = useId()
  const image = mood === 'sad' || mood === 'scooter' ? mood : 'otter'
  return (
    <span aria-hidden="true" className={'otter ' + mood} key={mood}>
      {mood === 'scooter' && (
        <svg className="road" viewBox="0 0 512 512">
          <path
            d="M24 509 H506"
            stroke="currentColor"
            opacity=".3"
            strokeWidth="9"
            strokeLinecap="round"
            strokeDasharray="64 38 14 29"
          />
          <g fill="none" strokeLinecap="round" stroke="currentColor" strokeWidth="9">
            <path className="wind" d="M8 309 H68 M42 347 H84" />
            <path className="wind late" d="M37 388 H72" />
          </g>
        </svg>
      )}
      <span className="character">
        <img src={'/' + image + '.webp'} width="512" height="512" alt="" />
        {mood === 'scooter' && (
          <svg viewBox="0 0 512 512">
            {/* Hubs sit behind the mudguards. One revolution covers the tire circumference. */}
            <clipPath id={mask}>
              <path d="M112 459h60v38h-60z M356 433h66v64h-66z" />
            </clipPath>
            <g clipPath={`url(#${mask})`}>
              {[142, 389].map((x) => (
                <g key={x} transform={'translate(' + x + ' 465)'}>
                  <g className="hub">
                    <circle r="23" fill="#b3bfce" />
                    <circle
                      r="15"
                      fill="none"
                      stroke="#64758c"
                      strokeWidth="7"
                      strokeDasharray="15.7 15.7"
                    />
                    <circle r="6" fill="#f3f5ff" />
                  </g>
                </g>
              ))}
            </g>
            <path className="headlight" d="M398 309l81-28v80l-81-32z" fill="#ffdc68" />
          </svg>
        )}
        {mood === 'sad' && (
          <svg viewBox="0 0 512 512">
            <g className="tear">
              <path
                d="M332 194Q305 225 332 227Q358 225 332 194"
                fill="#62caff"
                stroke="#246193"
                strokeWidth="3"
              />
              <circle cx="337" cy="213" fill="white" r="4" />
            </g>
            <path
              className="splash"
              d="M334 358l-16-19 M346 357l10-17 M367 366l17-7"
              stroke="#63cfff"
              strokeWidth="8"
              strokeLinecap="round"
            />
          </svg>
        )}
        {mood === 'checking' && (
          <svg viewBox="0 0 512 512">
            <g className="glass" strokeLinecap="round">
              <path d="M364 241l72 77" stroke="#15273c" strokeWidth="33" />
              <path d="M364 241l72 77" stroke="#ffc460" strokeWidth="18" />
              <circle
                cx="319"
                cy="188"
                r="72"
                stroke="#15273c"
                strokeWidth="16"
                fill="#7be5ff"
                fillOpacity=".42"
              />
              <path d="M272 184q1-25 29-40" fill="none" stroke="white" strokeWidth="12" />
            </g>
          </svg>
        )}
        {mood === 'done' && (
          <svg viewBox="0 0 512 512">
            {[
              [58, 184, 1],
              [440, 65, 0.82],
              [472, 228, 0.6],
            ].map(([x, y, r]) => (
              <g key={x} transform={'translate(' + x + ' ' + y + ') scale(' + r + ')'}>
                <path
                  className="sparkle"
                  d="M0 -46Q3 -6 33 0Q4 6 0 46Q-3 6 -33 0Q-3 -6 0 -46"
                  fill="#ffd155"
                  stroke="#da8634"
                  strokeWidth="4"
                />
              </g>
            ))}
          </svg>
        )}
      </span>
    </span>
  )
}
