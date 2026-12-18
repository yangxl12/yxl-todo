import { memo } from 'react'

// The ridges can stretch with the window. The boat stays in its own viewBox.
function Sailboat() {
  return (
    <svg className="sailboat" viewBox="0 0 90 105">
      <defs>
        <linearGradient id="sail" x2=".85" y2="1">
          <stop stopColor="#ffc071" />
          <stop offset="1" stopColor="#ff7b43" />
        </linearGradient>
      </defs>
      <path d="M45 7v64" stroke="#576c9e" strokeWidth="1.6" strokeLinecap="round" />
      <path d="M44 8 32 12l12 2Z" fill="#ff8754" />
      <path d="M47 11c5 20 13 36 25 49l-25 4Z" fill="#fff" />
      <path d="M43 17Q32 42 14 61l29 3Z" fill="url(#sail)" />
      <path d="M43 17 31 63l12 1Z" fill="#ee6436" opacity=".35" />
      <path d="m15 67 59-1q-4 8-12 9H24Z" fill="#4367ae" />
      <path d="M17 68h54l-3 3H20Z" fill="#fff" />
      <path d="M6 76h76m-67 5h16m37 1h12M4 86h9m34 5h16m-29 7h21" stroke="#fff" strokeLinecap="round" opacity=".8" />
      <path d="M21 78h47l-4 2H24Zm7 5h31l-2 1H30Z" fill="#5d86ce" opacity=".4" />
      <path d="M26 86h18v2H26Zm8 5h12v2H34Zm-3 4h11v1H31Zm9 6h6v1h-6Z" fill="#ff9862" opacity=".66" />
    </svg>
  )
}

function Mountains() {
  return (
    <svg className="mountains" viewBox="0 0 1440 340" preserveAspectRatio="none">
      <defs>
        <linearGradient id="peak" x2="0" y2="1">
          <stop stopColor="var(--peak)" />
          <stop offset="1" stopColor="var(--mist)" />
        </linearGradient>
        <linearGradient id="ridge" x2=".2" y2="1">
          <stop stopColor="var(--ridge)" />
          <stop offset="1" stopColor="var(--lake)" />
        </linearGradient>
        <linearGradient id="water" x2="0" y2="1">
          <stop stopColor="var(--mist)" />
          <stop offset=".26" stopColor="var(--lake)" />
          <stop offset="1" stopColor="var(--deep)" />
        </linearGradient>
        <radialGradient id="gleam" cx=".48" cy="0" r=".55">
          <stop stopColor="var(--shine)" stopOpacity=".86" />
          <stop offset="1" stopColor="var(--shine)" stopOpacity="0" />
        </radialGradient>
        <path id="pine" d="M0 0-2-11-11-9-6-16-13-15-6-26-10-25-5-34-8-34-3-44-5-43 0-61 5-43 3-44 8-34 5-34 10-25 6-26 13-15 6-16 11-9 2-11Z" />
        <g id="grove">
          <use href="#pine" transform="translate(0 4) scale(.75 .96)" />
          <use href="#pine" transform="translate(10 2) scale(.6)" />
          <use href="#pine" transform="translate(24 5) scale(.8 1.15)" />
          <use href="#pine" transform="translate(37 2) scale(.5 .75)" />
          <use href="#pine" transform="translate(46 2) scale(.42)" />
          <use href="#pine" transform="translate(56 4) scale(.54 .6)" />
        </g>
        <g id="shore">
          <path d="M0 129q42 16 85 41t78 31l63 7 19 6 49 5 6 4 43 5H0Z" />
          <use href="#grove" transform="translate(4 146) scale(1.5)" />
          <use href="#grove" transform="translate(67 184) scale(1.1 1.3)" />
          <use href="#grove" transform="translate(112 191) scale(.75 .87)" />
          <use href="#grove" transform="translate(166 204) scale(-.72 .62)" />
          <use href="#grove" transform="translate(171 208) scale(.5 .35)" />
          <use href="#grove" transform="translate(198 211) scale(.45 .48)" />
          <use href="#grove" transform="translate(230 217) scale(.4 .28)" />
          <use href="#grove" transform="translate(254 219) scale(.3 .2)" />
        </g>
        <path id="birds" d="M0 1q7 0 10 5 3-7 11-9m14-14q5 0 8 4 2-5 8-6M-27 3q4-1 6 3 1-4 5-5" fill="none" strokeWidth="2" strokeLinecap="round" />
      </defs>
      <g fill="var(--cloud)">
        <path d="M0 19c35-3 57 7 73 19 60-2 86 15 103 30 45-4 105 26 127 26H0Zm1440 19q-56-4-87 30-70 1-125 47h212Z" />
        <path d="M167 48q20-2 35 1 20-14 48 3 46 5 63 14Zm903 29q48-17 88-16 34-23 79-7l42 2Z" />
      </g>
      <use href="#birds" stroke="var(--bird)" transform="translate(319 86) scale(.76) rotate(-7)" />
      <use href="#birds" stroke="var(--bird)" transform="translate(1118 108) scale(-.5 .5)" />
      <path fill="url(#peak)" d="M0 119 63 80l49 6 32-12 19 4 25-8 43 23 15-2 32 13 28 2 37 17 20 1 20 11 41-6 18-10 16 7 18-4 23 15 16 1 23 15 39 11 27-3 37 9 56-14 25-13 13 5 40-10 17 5 20-4 42 17 38 7 21-4 30 4 20-14 32-7 25-18 29-6 17-18 22 7 10-1 22 16 20 6 34-9 22-16 33-7 45-38 15-2 30-25 14 7 17-6 32 22 19 1 28 20 26 7 27-14 38-2V218H0Z" />
      <path fill="var(--snow)" d="m1236 89 38-31 15-2 30-25 14 7 17-6 32 22 19 1 28 20-51-12-20 2-9-16-23 21 3-17-15 1-19 19 1-10ZM1049 118l17-18 21 7 10-1 22 16-21-8-5 4-16-8ZM89 99l55-25 19 4 25-8 43 23 15-2 48 17-51-8-10 4-36-14-21 5 13-16-29 8-13-3Z" />
      <path fill="url(#ridge)" d="M0 48c37 13 47 31 86 37s82 36 124 45c60 12 66 0 132 18s92 12 135 33c29 14 86 15 147 23l-6 8H0Zm1440 25c-62-2-92 18-143 29s-54 26-91 37c-40 11-63 8-90 24-42 24-77 2-147 22s-98 19-172 24l643 8Z" />
      <path fill="var(--hills)" d="M0 76q59 15 111 44t105 36q38 6 88 28t178 29H0Zm1440 35q-64 33-164 53t-134 28q-29 10-143 20h441Z" />
      <path fill="url(#water)" d="M0 210h1440v130H0z" />
      <path fill="url(#gleam)" d="M0 210h1440v130H0z" />
      <g fill="var(--forest)">
        <use href="#shore" />
        <use href="#shore" transform="translate(1440 -3) scale(-1.13 1)" />
        <use href="#shore" transform="translate(0 351) scale(1 -.54)" opacity=".23" />
        <use href="#shore" transform="translate(1440 347) scale(-1.13 -.54)" opacity=".23" />
      </g>
      <g fill="var(--shine)" opacity=".72">
        <path d="M0 228h318l-158 2Zm1116-5h324v3ZM49 244h112l-48 2Zm174 18h132l-79 2Zm32-24h186l-68 2ZM519 218h178l-67 1Zm178 14h102l-56 2Zm442 50h159l-63 2Zm-130-44h192l-88 2Zm235 15h169l-114 2ZM90 304h180l-82 2Zm449-19h198l-94 2Zm210 35h113l-48 2Z" />
        <path d="m583 245 1-7 1 7 7 1-7 1-1 6-1-6-6-1Zm-118 33 1-4 1 4 4 1-4 1-1 4-1-4-4-1Zm268-5 1-5 1 5 6 1-6 1-1 5-1-5-6-1Zm80-33 1-4 1 4 5 1-5 1-1 4-1-4-5-1Zm-218 66 1-4 1 4 5 1-5 1-1 4-1-4-5-1Z" />
      </g>
      <path stroke="var(--hills)" fill="none" opacity=".72" d="M0 260h92m-33 24h44m-78 3h14m267-32h60m125-16h76m-222 45h115m-55 35h52m300-19h67m-174-35h37m366 46h35m-53-54h55m139 37h124m-101-30h49m-32 52h71" />
    </svg>
  )
}

export const Lakeside = memo(function Lakeside() {
  return (
    <div className="lakeside" aria-hidden="true">
      <Mountains />
      <Sailboat />
    </div>
  )
})
