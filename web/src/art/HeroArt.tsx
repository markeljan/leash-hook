// The hero illustration, pasted from the approved artboards (Main.dc.html and Brand.dc.html).
// Only the attribute names were converted to JSX. SVG art carries its own brand colours:
// white, lime #C8F03C and the on-ink caption grey #A9B2BF.
import type { SVGProps } from 'react';

export type ArtProps = Omit<SVGProps<SVGSVGElement>, 'viewBox' | 'children'>;

export interface HeroArtProps extends ArtProps {
  /** The two hand-written captions of the Overview hero. False gives the brand-sheet drawing (520 x 300, no captions). Default true. */
  captions?: boolean;
}

const HERO_LABEL =
  'A price line moving through three range bands that step upward to follow it, tethered to a handle ring';

/** Hero illustration. It sits on an ink panel and scales to the width of its box. */
export function HeroArt({ captions = true, className, ...rest }: HeroArtProps) {
  if (!captions) {
    return (
      <svg
        viewBox="0 0 520 300"
        role="img"
        aria-label={HERO_LABEL}
        className={className ?? 'block h-auto w-full'}
        {...rest}
      >
        <path
          d="M0 50h520M0 120h520M0 190h520M0 260h520"
          stroke="#FFFFFF"
          strokeOpacity="0.08"
          strokeWidth="1"
        />
        <rect
          x="20"
          y="162"
          width="160"
          height="72"
          rx="12"
          fill="#C8F03C"
          fillOpacity="0.14"
          stroke="#C8F03C"
          strokeOpacity="0.75"
          strokeWidth="1.5"
          strokeDasharray="5 6"
        />
        <rect
          x="180"
          y="112"
          width="160"
          height="72"
          rx="12"
          fill="#C8F03C"
          fillOpacity="0.14"
          stroke="#C8F03C"
          strokeOpacity="0.75"
          strokeWidth="1.5"
          strokeDasharray="5 6"
        />
        <rect
          x="340"
          y="52"
          width="160"
          height="72"
          rx="12"
          fill="#C8F03C"
          fillOpacity="0.14"
          stroke="#C8F03C"
          strokeOpacity="0.75"
          strokeWidth="1.5"
          strokeDasharray="5 6"
        />
        <path
          d="M20 206C60 172 90 224 130 188S172 152 205 160 262 178 300 134 352 88 392 104 440 96 470 84"
          fill="none"
          stroke="#FFFFFF"
          strokeWidth="3"
          strokeLinecap="round"
        />
        <path
          d="M446 234C440 192 512 168 473 94"
          fill="none"
          stroke="#C8F03C"
          strokeWidth="3.5"
          strokeLinecap="round"
        />
        <circle cx="446" cy="254" r="20" fill="none" stroke="#FFFFFF" strokeWidth="4" />
        <circle
          cx="470"
          cy="84"
          r="17"
          fill="none"
          stroke="#C8F03C"
          strokeOpacity="0.4"
          strokeWidth="2"
        />
        <circle cx="470" cy="84" r="8" fill="#C8F03C" />
      </svg>
    );
  }
  return (
    <svg
      viewBox="0 0 520 320"
      role="img"
      aria-label={HERO_LABEL}
      className={className ?? 'block h-auto w-full'}
      {...rest}
    >
      <path
        d="M0 60h520M0 130h520M0 200h520M0 270h520"
        stroke="#FFFFFF"
        strokeOpacity="0.08"
        strokeWidth="1"
      />
      <rect
        x="20"
        y="172"
        width="160"
        height="72"
        rx="12"
        fill="#C8F03C"
        fillOpacity="0.14"
        stroke="#C8F03C"
        strokeOpacity="0.75"
        strokeWidth="1.5"
        strokeDasharray="5 6"
      />
      <rect
        x="180"
        y="122"
        width="160"
        height="72"
        rx="12"
        fill="#C8F03C"
        fillOpacity="0.14"
        stroke="#C8F03C"
        strokeOpacity="0.75"
        strokeWidth="1.5"
        strokeDasharray="5 6"
      />
      <rect
        x="340"
        y="62"
        width="160"
        height="72"
        rx="12"
        fill="#C8F03C"
        fillOpacity="0.14"
        stroke="#C8F03C"
        strokeOpacity="0.75"
        strokeWidth="1.5"
        strokeDasharray="5 6"
      />
      <path
        d="M20 216C60 182 90 234 130 198S172 162 205 170 262 188 300 144 352 98 392 114 440 106 470 94"
        fill="none"
        stroke="#FFFFFF"
        strokeWidth="3"
        strokeLinecap="round"
      />
      <path
        d="M446 244C440 202 512 178 473 104"
        fill="none"
        stroke="#C8F03C"
        strokeWidth="3.5"
        strokeLinecap="round"
      />
      <circle cx="446" cy="264" r="20" fill="none" stroke="#FFFFFF" strokeWidth="4" />
      <circle
        cx="470"
        cy="94"
        r="17"
        fill="none"
        stroke="#C8F03C"
        strokeOpacity="0.4"
        strokeWidth="2"
      />
      <circle cx="470" cy="94" r="8" fill="#C8F03C" />
      <text x="28" y="264" fill="#A9B2BF" fontFamily="Inter, system-ui, sans-serif" fontSize="13">
        your range follows the price
      </text>
      <text x="350" y="300" fill="#A9B2BF" fontFamily="Inter, system-ui, sans-serif" fontSize="13">
        you hold the handle
      </text>
    </svg>
  );
}
