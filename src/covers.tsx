import type { AppId } from '../shared.ts'
function Sky() {
  return (
    <>
      <path
        fill="#fff"
        opacity=".52"
        d="M0 80Q11 55 42 61A44 44 0 0 1 124 69Q152 62 165 88Q190 83 198 98H0ZM379 64Q385 50 404 51Q417 23 451 33Q478 12 504 33Q519 48 518 57Q553 41 560 66V73H370Z"
      />
      <path
        fill="#fff"
        opacity=".65"
        d="M0 92Q28 64 66 91A48 48 0 0 1 156 112Q192 94 222 126L348 137Q389 86 439 101Q467 71 506 82Q548 59 560 77V170H0Z"
      />
      <path
        fill="#a4d8f6"
        d="M0 112Q40 99 59 126Q117 91 169 143Q211 122 267 154L326 145Q369 104 415 125Q475 87 516 121Q537 103 560 102V170H0Z"
      />
      <path
        fill="#c6ebff"
        d="M0 142Q45 125 71 151Q107 126 148 156Q204 126 265 170H0ZM329 170Q360 136 425 149Q446 124 480 143Q524 120 560 143V170Z"
      />
      <path
        fill="#fff"
        opacity=".75"
        d="M130 42q5-7 12-6q10-19 25 0q8-2 14 6ZM389 93q5-6 10-5q9-15 20-1q8-1 13 6Z"
      />
    </>
  )
}
function Mountain() {
  return (
    <>
      <circle cx="416" cy="68" r="52" fill="#ffe1aa" opacity=".45" />
      <circle cx="416" cy="68" r="34" fill="#fff3cd" />
      <path
        fill="#fff1d2"
        opacity=".72"
        d="M64 49h121l-33-4-10-5-18-1-11 5ZM314 66h89l-19-3-7-5-13-1-18 6Z"
      />
      <path
        fill="#ef9b9d"
        d="M0 110L103 64 138 77 179 56 230 100 354 111 389 91 423 95 478 53 531 86 560 79V170H0Z"
      />
      <path
        fill="#b281a9"
        d="M0 76L54 95 101 87 145 116 208 92 254 117 333 122 390 99 412 108 498 78 560 104V170H0Z"
      />
      <path
        fill="#836aa2"
        d="M0 93L77 121 115 119 198 145 251 143 337 150 377 142 449 112 478 117 560 86V170H0Z"
      />
      <path
        fill="#634e89"
        d="M0 105Q41 110 91 139L160 150 210 170H0ZM350 170L450 140Q517 106 560 119V170Z"
      />
      <path
        stroke="#895074"
        fill="none"
        strokeLinecap="round"
        strokeWidth="1.7"
        d="M156 33q5 0 8 4 3-5 8-5M148 43q3 0 5 3 2-4 5-4M354 46q4 0 6 3 2-4 6-4"
      />
    </>
  )
}
function Bridge() {
  return (
    <>
      <circle cx="366" cy="64" r="32" fill="#fff1bc" />
      <path
        d="M37 53H153L127 49 118 42 100 42 87 49ZM319 43H398L386 40 375 35 360 35 345 40Z"
        fill="#fff5df"
        opacity=".8"
      />
      <path fill="#dc8384" d="M0 50Q79 55 145 99T276 99L348 97Q407 117 470 67Q510 38 560 48V134H0Z" />
      <path fill="#ab647e" d="M0 72Q41 58 112 106L169 120H382Q421 91 463 99T560 75V139H0Z" />
      <path fill="#a16da0" d="M0 124H560V170H0Z" />
      <path
        fill="#ffb28e"
        opacity=".9"
        d="M300 125H421L352 129 406 133 343 137 388 141 357 144 399 151H315L347 146 292 141 329 138 283 130Z"
      />
      <path
        fill="none"
        stroke="#993b56"
        strokeWidth="3"
        d="M0 109Q130 109 173 29Q280 159 387 29Q430 109 560 109"
      />
      {[0, 1].map((i) => (
        <g key={i} transform={i ? 'translate(560 0) scale(-1 1)' : undefined}>
          <path
            d="M55 108V104M82 108V99M108 108V89M128 108V79M146 108V65M160 108V48M188 108V46M201 108V59M216 108V71M232 108V81M249 108V90"
            stroke="#af4857"
            strokeWidth="1.8"
          />
          <path fill="#99334f" d="M161 145V136H166L169 23H177L180 136H185V145Z" />
          <path fill="#ff805f" d="M169 23H172L170 136H166Z" />
          <path fill="#724163" d="M152 145H192V151H152Z" />
          <path d="M0 153Q62 122 131 149T249 170H0Z" fill="#5a426b" />
        </g>
      ))}
      <path d="M0 112Q280 99 560 112" fill="none" stroke="#8c324b" strokeWidth="8" />
      <path d="M0 108Q280 95 560 108" fill="none" stroke="#ffb886" strokeWidth="2" />
      <path stroke="#ffe0bf" strokeWidth="2" d="M206 141H242M132 134H150M266 160H330M418 130H483" />
    </>
  )
}
function Castle() {
  return (
    <>
      <path d="M376 14a29 29 0 1 0 31 39 30 30 0 0 1-31-39" fill="#fff6ca" />
      {[
        [96, 68],
        [152, 29],
        [204, 51],
        [433, 18],
        [462, 70],
        [350, 8],
        [42, 16],
        [205, 16],
        [322, 32],
        [424, 67],
        [126, 78],
      ].map(([x, y]) => (
        <path
          key={x}
          transform={'translate(' + x + ' ' + y + ')'}
          d="M-5 0L-1-1 0-5 1-1 5 0 1 1 0 5-1 1Z"
          fill="white"
        />
      ))}
      <path d="M0 64L110 124 237 97 338 130 560 47V170H0Z" fill="#7661a2" />
      <path d="M0 128L125 109 217 140 374 118 430 140 560 94V170H0Z" fill="#594983" />
      {[152, 374].map((x) => (
        <g key={x} transform={'translate(' + x + ' 0)'}>
          <path d="M19 48V30L43 36 19 43" fill="#fab67a" />
          <path d="M19 30V50" stroke="#322e63" strokeWidth="2" />
          <path d="M-5 74L19 45 43 74Z" fill="#2a285c" />
          <path d="M2 146V79L-4 72H42L36 79V146Z" fill="#39306b" />
          <path d="M19 72H42L36 79V137H19Z" fill="#272659" />
          <path d="M10 100V91a3 3 0 0 1 6 0V100ZM23 100V91a3 3 0 0 1 6 0V100Z" fill="#ffdda5" />
        </g>
      ))}
      <path
        d="M0 110H153V122H188V107H199V116H211V107H222V116H338V107H349V116H361V107H374V125H410V110H560V170H0Z"
        fill="#383368"
      />
      <path d="M0 113Q80 108 163 131T313 147Q445 109 560 125V170H0Z" fill="#242753" />
    </>
  )
}
function Village() {
  return (
    <>
      <circle cx="166" cy="45" r="21" fill="#fff6bc" />
      <path
        d="M320 58Q326 45 342 49A20 20 0 0 1 381 47Q405 42 409 58ZM80 38Q84 29 101 29A16 16 0 0 1 130 31Q139 30 143 38Z"
        fill="white"
        opacity=".75"
      />
      <path d="M0 110Q77 27 211 93T448 91Q505 58 560 91V170H0Z" fill="#75c9a4" />
      <path d="M0 125Q140 140 348 86T560 126V170H0Z" fill="#38aaa0" />
      {[78, 205, 345, 427, 496].map((x, i) => (
        <g key={x} transform={'translate(' + x + ' ' + (i % 2 ? 124 : 117) + ')'}>
          <path stroke="#117a76" strokeWidth="4" d="M0-20V0" />
          <path fill="#16847a" d="M0-55L-16-9H16Z" />
        </g>
      ))}
      {[95, 162, 386, 480].map((x, i) => (
        <g
          key={x}
          transform={
            'translate(' + x + ' ' + (i % 2 ? 122 : 128) + ') scale(' + (i === 2 ? 1.12 : 0.9) + ')'
          }
        >
          <path fill="#fffadd" d="M-24 0V-33L0-56 24-33V0Z" />
          <path fill="#ffd7a0" d="M0-56L24-33V0H0Z" />
          <path
            fill="#126c76"
            d="M-32-31L-18-45V-58H-10V-52L0-62 32-31 27-26 0-52-27-26ZM-16 0V-20H-5V0ZM4-21H15V-10H4Z"
          />
        </g>
      ))}
      <path d="M0 149Q100 91 251 130T560 93V170H0Z" fill="#0c9385" />
      <path d="M0 150Q216 177 390 121Q474 108 560 148V170H0Z" fill="#087582" />
    </>
  )
}
function Highway() {
  return (
    <>
      <path
        d="M0 13L192 60 0 33ZM560 5L367 64 560 26ZM0 67L204 84 0 80ZM560 54L370 85 560 68Z"
        fill="#f3fdff"
        opacity=".75"
      />
      <path d="M0 111L89 68 159 98 184 81 265 109 329 115 412 68 466 97 560 53V170H0Z" fill="#5bade6" />
      <path d="M0 74L111 102 153 94 231 128 393 106 456 82 560 90V170H0Z" fill="#2470bc" />
      <path d="M0 105L205 130 327 128 560 94V170H0Z" fill="#15499f" />
      <path d="M103 170L273 113H287L457 170Z" fill="#f4ffff" />
      <path d="M121 170L274 113H286L439 170Z" fill="#303f89" />
      <path d="M131 170L274 113H286L429 170Z" fill="#203572" />
      <path d="M277 140H283L284 148H276ZM274 155H286L290 170H270Z" fill="#fff8b2" />
      <path d="M0 158L205 136 0 147ZM560 135L394 141 560 150Z" fill="#84e8ff" />
      {[0, 1].map((i) => (
        <g key={i} transform={i ? 'translate(560 0) scale(-1 1)' : undefined}>
          <path d="M135 141V94M196 128V105" stroke="#1b336d" strokeWidth="4" />
          <path d="M110 101L152 113V72L110 55ZM183 108L206 114V89L183 80Z" fill="#ffe574" />
          <path
            d="M120 68L138 91 120 96M189 89L198 102 189 105"
            stroke="#263a7e"
            strokeWidth="5"
            fill="none"
          />
        </g>
      ))}
    </>
  )
}
function Satellite() {
  return (
    <>
      {[
        [56, 48],
        [118, 26],
        [142, 96],
        [226, 24],
        [336, 6],
        [393, 74],
        [174, 16],
        [453, 35],
        [318, 48],
        [491, 67],
      ].map(([x, y], i) => (
        <circle key={x} cx={x} cy={y} r={i % 3 ? 1.8 : 3} fill="white" opacity=".8" />
      ))}
      <path d="M19 182Q165 46 336 87Q452 111 507 184Z" fill="#077f95" stroke="#83faec" strokeWidth="6" />
      <path
        d="M97 130L162 112 202 118 191 131 216 142 201 156 155 155 142 172 72 172ZM345 94L384 108 392 119 380 130 349 124 331 110ZM386 141L416 125 481 162 481 170 393 170Z"
        fill="#43cdad"
      />
      <path
        d="M42 66Q243 197 464 23M98 170Q233 38 536 72"
        fill="none"
        stroke="#d7ffef"
        opacity=".68"
        strokeWidth="2"
        strokeDasharray="5 6"
      />
      <g transform="translate(176 56) rotate(-32)">
        <path d="M-37 0H37" stroke="#baffe9" strokeWidth="4" />
        <path d="M-42-10H-16V10H-42ZM16-10H42V10H16Z" fill="#3ecfda" stroke="#cbfff8" strokeWidth="2" />
        <path d="M-29-10V10M29-10V10M-42 0H-16M16 0H42" stroke="#cbfff8" />
        <rect x="-10" y="-13" width="20" height="27" rx="3" fill="#fff4c2" />
        <path d="M-14 26A14 14 0 0 1 14 26Z" fill="#fff" />
        <circle cy="31" r="3" fill="#fff" />
      </g>
      <circle cx="394" cy="60" r="12" fill="#bbffeb" opacity=".3" />
      <circle cx="394" cy="60" r="5" fill="white" />
    </>
  )
}
function Radio() {
  return (
    <>
      <path
        fill="#dbb6ff"
        d="M0 48L42 49 111 87 150 82 245 132 378 133 452 76 560 61V170H0Z"
        opacity=".5"
      />
      <path d="M0 121L101 87 192 114 312 123 413 112 512 69 560 98V170H0Z" fill="#8470d0" />
      <g
        transform="translate(385 44)"
        fill="none"
        stroke="#fff1ff"
        strokeLinecap="round"
        strokeWidth="4"
      >
        {[16, 29, 42].map((r) => (
          <path
            key={r}
            d={
              'M-' +
              r * 0.72 +
              ' -' +
              r * 0.71 +
              'a' +
              r +
              ' ' +
              r +
              ' 0 0 0 0 ' +
              r * 1.42 +
              'M' +
              r * 0.72 +
              ' -' +
              r * 0.71 +
              'a' +
              r +
              ' ' +
              r +
              ' 0 0 1 0 ' +
              r * 1.42
            }
          />
        ))}
        <path stroke="#423885" d="M-22 136L0 0 22 136M-14 105L9 72H-9L14 105Z" />
        <circle r="6" fill="#ff716f" strokeWidth="3" />
      </g>
      <path
        fill="#53449c"
        d="M0 123H62V83H79V111H94V68H116V122H147V84H178V138H192V105H214V123H361V115H456V85H487V115H501V92H560V170H0Z"
      />
      <path
        fill="#352f77"
        d="M0 95H74V132H103V107H129V142H160V112H185V88H209V132H231V146H328V127H347V141H414V94H439V110H461V133H523V101H560V170H0Z"
      />
      {[115, 154, 166, 193, 201, 420, 430, 448].map((x, i) => (
        <path
          key={x}
          d={'M' + x + ' ' + (i % 2 ? 119 : 108) + 'v5m0 7v5m0 7v5'}
          stroke="#ffdfaa"
          strokeWidth="4"
        />
      ))}
    </>
  )
}

const illustrations = {
  nextcloud: Sky,
  immich: Mountain,
  homeassistant: Village,
  vaultwarden: Castle,
  technitium: Radio,
  openspeedtest: Highway,
  'nginx-proxy-manager': Bridge,
  'ddns-updater': Satellite,
}
export function Illustration({ app }: { app: AppId }) {
  const Picture = illustrations[app]
  return (
    <svg viewBox="0 0 560 170" preserveAspectRatio="xMidYMid slice">
      <Picture />
    </svg>
  )
}
