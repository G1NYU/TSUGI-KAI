import React from 'react';
import './ink-cat.css';

/** One identity, including its posture and ink, shared by every built-in cat. */
function InkCatCharacter() {
  return <g data-mascot-character="tsugi-ink-cat">
    <path data-mascot-ground d="M56 253Q125 247 207 253Q208 254 202 256H62Q54 256 56 253Z" fill="#070708" opacity=".34"/>
    <g className="tail"><path d="M159 245C185 257 220 253 224 230C226 217 217 211 209 215C203 219 205 228 212 228" fill="none" stroke="#181419" strokeWidth="17" strokeLinecap="round"/><path d="M165 246C194 258 222 249 224 230" fill="none" stroke="#625465" strokeOpacity=".64" strokeWidth="1.7" strokeLinecap="round"/></g>
    <path data-mascot-paws d="M96 143C104 162 89 179 82 195C75 210 72 224 79 238L72 249Q70 255 83 255H172Q182 255 178 249L173 241C180 233 182 225 180 214C177 186 157 167 144 148Z"
      fill="#070708" stroke="#625465" strokeOpacity=".68" strokeWidth="2.1" strokeLinejoin="round"/>
    <path d="M142 169C155 191 152 215 145 242M91 245Q106 250 114 245M133 249Q149 251 157 246" fill="none" stroke="#5d505e" strokeOpacity=".78" strokeWidth="1.6" strokeLinecap="round"/>
    <g className="head">
      <g className="ear-left"><path d="M66 103C64 84 68 51 77 28Q81 18 87 28L117 78 112 102Z" fill="#070708" stroke="#625465" strokeOpacity=".75" strokeWidth="2" strokeLinejoin="round"/><path d="M76 77Q76 56 82 37L99 70Z" fill="#40313f"/></g>
      <g className="ear-right"><path d="M140 79L161 36Q166 25 171 35C183 55 189 82 185 106L146 102Z" fill="#070708" stroke="#625465" strokeOpacity=".75" strokeWidth="2" strokeLinejoin="round"/><path d="M151 72L166 44Q176 66 177 80Z" fill="#40313f"/></g>
      <path d="M65 108Q65 78 99 74Q125 71 147 76Q183 80 188 104Q196 132 179 149Q160 169 126 169Q91 169 73 153Q59 139 65 108Z"
        fill="#070708" stroke="#625465" strokeOpacity=".69" strokeWidth="2"/>
      <path d="M67 129Q53 130 44 135M70 135Q52 138 46 145M187 128Q198 128 208 132M185 135Q200 137 206 143" stroke="#8c7789" strokeOpacity=".83" strokeWidth="1.5" strokeLinecap="round" fill="none"/>
      <g className="eyes-open">
        <path d="M84 113C85 100 100 98 110 107Q119 116 111 126C103 134 88 130 85 121Z" fill="#ecebe5"/>
        <path d="M142 108C151 99 167 101 170 113Q174 124 162 129C153 133 141 126 140 119Q138 114 142 108Z" fill="#ecebe5"/>
        <g className="eye-gaze"><ellipse cx="104" cy="116" rx="4" ry="7" fill="#070708"/><ellipse cx="159" cy="116" rx="4" ry="7" fill="#070708"/></g>
      </g>
      <path className="eyes-rest" d="M86 117Q100 124 113 115M142 115Q155 124 169 117" fill="none" stroke="#ecebe5" strokeWidth="2.4" strokeLinecap="round"/>
      <path className="eyes-satisfied" d="M86 118Q99 107 113 116M142 116Q154 107 169 118" fill="none" stroke="#ecebe5" strokeWidth="2.4" strokeLinecap="round"/>
      <path d="M123 132Q127 129 131 132L127 136Z" fill="#b590a0"/>
    </g>
  </g>;
}

/** Variants change framing or add a prop, never the character's geometry.
 * The desk crop ends at y=256 for optically aligned album artwork. */
export const InkCat = React.memo(React.forwardRef<SVGSVGElement, {variant?: 'cover' | 'desk' | 'reader'}>(function InkCat({variant = 'cover'}, ref) {
  const reading = variant === 'reader';
  return <svg ref={ref} className="tsugi-ink-cat" data-mascot-art="cat" data-mascot-pose="seated" data-cat={reading ? 'reader' : 'listener'} data-idle={reading ? 'false' : 'true'} data-celebrate="false" viewBox={variant === 'desk' ? "0 0 250 256" : "0 0 250 280"} aria-hidden="true" focusable="false">
    <InkCatCharacter />
    {reading && <g className="book" transform="translate(24 43) scale(.8)">
{/* The cat sees the pages. The viewer sees two cover panels and the spine. */}
<path d="M49 182Q79 177 102 184Q119 189 125 202Q131 189 148 184Q176 178 201 182L202 204Q175 201 150 211L125 221 100 211Q75 202 48 204Z" fill="#e2d9c4"/>
<path className="page" d="M125 204Q137 181 161 173Q172 169 184 173L185 188Q152 190 125 210Z" fill="#ece6d5" stroke="#b6ab98" strokeWidth=".7"/>
<path d="M54 190Q91 190 125 209Q159 190 196 190M55 195Q92 195 125 214Q158 195 195 195" fill="none" stroke="#b5a68e" strokeWidth="1" strokeLinecap="round"/>
<path d="M44 195Q44 191 49 192Q91 194 122 210L122 269Q88 253 52 251Q46 251 46 245Z" fill="#8e5547" stroke="#412e29" strokeWidth="1.1" strokeLinejoin="round"/>
<path d="M128 210Q160 194 201 192Q206 191 206 195L204 245Q204 251 198 251Q162 253 128 269Z" fill="#a96b54" stroke="#412e29" strokeWidth="1.1" strokeLinejoin="round"/>
<path d="M122 210Q125 212 128 210L128 269Q125 273 122 269Z" fill="#6b4038"/>
<path d="M52 201Q88 202 114 216M136 216Q162 202 198 201" stroke="#d9ad90" strokeOpacity=".32" fill="none" strokeWidth="1"/>
{/* Two paws wrap the outer edges of the closed-facing covers. */}
<path d="M47 220Q35 218 35 228Q35 239 45 241L54 239Q59 237 57 232Q61 228 56 223Z" fill="#070708"/>
<path d="M45 228L54 229M45 234L53 235" stroke="#424247" strokeWidth=".85" strokeLinecap="round"/>
<g className="forepaw"><path d="M203 220Q215 218 215 228Q215 239 205 241L196 239Q191 237 193 232Q189 228 194 223Z" fill="#070708"/><path d="M205 228L196 229M205 234L197 235" stroke="#424247" strokeWidth=".85" strokeLinecap="round"/></g></g>}
<g className="music-notes" aria-hidden="true" pointerEvents="none" fill="#eeece7" opacity="0">
  <g className="floating-note" data-x="36" data-y="100" data-offset="0"><ellipse cx="0" cy="8" rx="4.4" ry="3.2" transform="rotate(-22 0 8)"/><path d="M4 8V-8Q10-6 10-1Q7-3 4-2" stroke="#eeece7" strokeWidth="1.7" strokeLinejoin="round"/></g>
  <g className="floating-note" data-x="216" data-y="105" data-offset=".36"><ellipse cx="0" cy="8" rx="3.9" ry="2.9" transform="rotate(-22 0 8)"/><ellipse cx="11" cy="5" rx="3.9" ry="2.9" transform="rotate(-22 11 5)"/><path d="M3.3 7V-7L14.3-10V4M3.3-5L14.3-8" fill="none" stroke="#eeece7" strokeWidth="2" strokeLinejoin="round"/></g>
  <g className="floating-note" data-x="203" data-y="54" data-offset=".69"><ellipse cx="0" cy="6" rx="3.4" ry="2.5" transform="rotate(-22 0 6)"/><path d="M3 6V-6Q8-4 8 0L3-1" stroke="#eeece7" strokeWidth="1.3" strokeLinejoin="round"/></g>
</g>
  </svg>;
}));
